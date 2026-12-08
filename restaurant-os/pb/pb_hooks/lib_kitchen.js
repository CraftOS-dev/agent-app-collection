/// <reference path="../pb_data/types.d.ts" />
/**
 * The kitchen (BUILD_SPEC 2.2, phase1-contract 4): what a fire sends to each
 * station, item and ticket done, the order each check becomes on the expo
 * and the order board.
 *
 * A fire of a check (check.fired { check, lines }) makes one ticket per
 * station: each sent line goes to its own station and each set-meal part
 * (lineSnapshot.parts) to the part's station, as its own kitchen item. Fire
 * by prep time: a line starts at the register's fire_at (within a course
 * the longest dish starts now and the others when they would finish with
 * it); a part is served with its line (the line's course) and starts when it
 * would finish with the longest dish of that course in this fire. Until
 * then the item is paced (grey italic).
 *
 * Items are done one by one (a tap) or all at once (bump). A line is ready
 * when every kitchen item made from it, at every station, is done or void;
 * the kitchen then calls lib_checks.linesReady (and linesServed when the
 * food leaves the pass; linesUnready when a recall or an untick puts it back
 * to cooking). A void of a sent line (check.voided) strikes its items
 * through (VOID). A guest allergy marked on the line (check_lines.allergy)
 * travels to its kitchen items and is the red ALLERGY chip; the dish's own
 * allergens show only when the outlet's "Show dish allergens" is on.
 *
 * Tickets follow their check: a move (check.moved) or a transfer to another
 * server (check.transferred) rewrites the ticket headers; a merge
 * (check.merged) moves the merged checks' tickets and order to the check
 * they joined; a later allergy mark (check.allergy) reaches items already
 * on the screens.
 *
 * Orders (kitchen_orders, one per check): preparing while a ticket of the
 * current round is open; ready when every station bumped (or when the expo
 * says Ready, by the outlet's setting); collected when someone hands it
 * over. A new fire after ready starts a new round. The order board shows the
 * order types the outlet chose, ready numbers for its dwell minutes.
 *
 * Events the kitchen emits (inside the action's transaction):
 *   kitchen.ready { check, station, lines }   lines of a check just went ready
 *                                             (station: the ticket's; '' when
 *                                             the expo readied the whole order)
 *   order.ready { check }                     the whole order is ready (the last
 *                                             station bumped, or the expo's Ready)
 * check is the register's check summary (lib_checks.summary); lines are ids.
 *
 * Contract (phase1-contract 4, BUILD_SPEC 3.5):
 *   onFire(ctx, { check, lines })          subscriber of check.fired
 *   onVoided(ctx, { check, lines, whole }) subscriber of check.voided
 *   onMoved, onTransferred, onMerged, onAllergy   subscribers of check.moved, check.transferred, check.merged, check.allergy
 *   linesAfter(ctx, lineIds, at, station)  lines done everywhere go ready (emits kitchen.ready)
 *   syncOrder(ctx, checkId, at)            the order follows its tickets (emits order.ready)
 *   readyOf(app, checkId) -> { ready, stations: [{ station, done, total }] }
 *   times(app, outletId, from, to) -> ticket times by station (reports)
 */

const MODES = ['dine_in', 'takeaway', 'delivery', 'counter', 'tab', 'online', 'qr'];
const DEFAULTS = { ready_by: 'stations', serve_on_bump: false, board_dwell_min: 5, board_modes: ['counter', 'takeaway', 'online'], chime: true, show_dish_allergens: false };
const DEFAULT_THRESHOLDS = { amber_min: 8, red_min: 15 };
const ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}

/* ---------------------------------------------------------------- time */

/** A stored PocketBase date ('2026-11-19 08:00:00.000Z') or an ISO text as milliseconds (0 when empty). */
function msOf(v) {
  if (v === undefined || v === null || v === '') return 0;
  const n = Date.parse(String(v).replace(' ', 'T'));
  return Number.isNaN(n) ? 0 : n;
}

/** Milliseconds as the stored date text, for SQL comparisons. */
function pb(ms) {
  return new Date(ms).toISOString().replace('T', ' ');
}

/** A stored date as ISO text for the screens ('' when empty). */
function iso(v) {
  const n = msOf(v);
  return n === 0 ? '' : new Date(n).toISOString();
}

/** '{:p0}, {:p1}' and the bind object for an IN list. */
function inList(ids, prefix, bind) {
  const b = bind || {};
  const out = ids.map((id, i) => {
    b[prefix + i] = id;
    return '{:' + prefix + i + '}';
  });
  return { sql: out.length > 0 ? out.join(', ') : "''", bind: b };
}

/* ------------------------------------------------------------ settings */

/** The kitchen settings of an outlet (defaults until someone saves them). */
function settingsOf(app, outletId) {
  const r = u().findOne(app, 'kitchen_settings', 'outlet = {:o}', { o: outletId || '' });
  if (r === null) return Object.assign({ outlet: outletId || '' }, DEFAULTS, { board_modes: DEFAULTS.board_modes.slice() });
  const modes = (u().jsonOf(r, 'board_modes', null) || DEFAULTS.board_modes).filter((m) => MODES.indexOf(m) >= 0);
  return {
    outlet: outletId,
    ready_by: r.getString('ready_by') || DEFAULTS.ready_by,
    serve_on_bump: r.getBool('serve_on_bump'),
    board_dwell_min: r.getInt('board_dwell_min') || DEFAULTS.board_dwell_min,
    board_modes: modes,
    chime: r.getBool('chime'),
    show_dish_allergens: r.getBool('show_dish_allergens'),
  };
}

/** The outlet's ticket colours: amber and red after these minutes. */
function thresholdsOf(app, outletId) {
  const r = u().one(app, 'SELECT kitchen FROM outlets WHERE id = {:o}', { kitchen: '' }, { o: outletId || '' });
  let k = {};
  try {
    k = r !== null && r.kitchen !== '' ? JSON.parse(r.kitchen) || {} : {};
  } catch {
    k = {};
  }
  const amber = Number.isInteger(k.amber_min) && k.amber_min > 0 ? k.amber_min : DEFAULT_THRESHOLDS.amber_min;
  const red = Number.isInteger(k.red_min) && k.red_min > amber ? k.red_min : Math.max(amber + 1, DEFAULT_THRESHOLDS.red_min);
  return { amber_min: amber, red_min: red };
}

/** Allergen names of the outlet's list: { code: name }. */
function allergenNames(app, outletId) {
  const r = u().one(app, 'SELECT allergen_list FROM outlets WHERE id = {:o}', { allergen_list: '' }, { o: outletId || '' });
  const out = {};
  for (const a of L('lib_countries').allergens(r !== null && r.allergen_list !== '' ? r.allergen_list : 'eu14')) out[a.code] = a.name;
  return out;
}

/** Courses in serving order: { code: { name, sort } }. */
function courseNames(app) {
  const out = {};
  for (const c of L('lib_menu').coursesList(app)) out[c.code] = { name: c.name, sort: c.sort };
  return out;
}

/** Active stations of an outlet (expo stations aside: nothing cooks there). */
function stationsOf(app, outletId) {
  return L('lib_menu')
    .stationList(app, outletId)
    .filter((s) => s.active && s.kind !== 'expo')
    .map((s) => ({ id: s.id, name: s.name, kind: s.kind, print: s.print, sort: s.sort }));
}

/** A station of the outlet by id or name (404 naming stations.list). */
function stationRef(app, outletId, ref) {
  const util = u();
  const r = String(ref || '').trim();
  if (r === '') throw util.fail(400, 'Give the station id or name. Run stations.list to see them.', 'missing_param', { param: 'station' });
  const row = util.one(app, 'SELECT id, name, kind, print, active FROM stations WHERE outlet = {:o} AND (id = {:r} OR LOWER(name) = LOWER({:r})) ORDER BY active DESC LIMIT 1', { id: '', name: '', kind: '', print: false, active: false }, { o: outletId, r: r });
  if (row === null) throw util.fail(404, 'No station "' + r + '" at this outlet. Run stations.list to see them.', 'not_found', { param: 'station' });
  return row;
}

/* ------------------------------------------------------------- records */

function ticketRef(ctx, id) {
  const util = u();
  const r = String(id || '').trim();
  if (r === '') throw util.fail(400, 'Give the ticket id.', 'missing_param', { param: 'ticket' });
  const rec = util.byId(ctx.app, 'kitchen_tickets', r);
  if (rec === null) throw util.fail(404, 'No kitchen ticket ' + r + '. Run kitchen.board to see the open tickets.', 'not_found', { param: 'ticket' });
  L('lib_outlets').mustSee(ctx, rec.getString('outlet'));
  return rec;
}

function orderOf(app, checkId) {
  return u().findOne(app, 'kitchen_orders', 'check = {:c}', { c: checkId || '' });
}

/** The order of a check given by id, or by its number today at the outlet. */
function orderRef(ctx, p, outletId) {
  const util = u();
  const app = ctx.app;
  const check = util.str(p, 'check', '');
  let rec = null;
  if (check !== '') rec = orderOf(app, check);
  else {
    const n = util.int(p, 'number', 0, 0);
    if (n === 0) throw util.fail(400, 'Give the check id (check) or the order number (number).', 'missing_param', { param: 'check' });
    rec = util.findOne(app, 'kitchen_orders', 'outlet = {:o} && number = {:n} && day = {:d}', { o: outletId, n: n, d: L('lib_outlets').today(app, outletId) });
  }
  if (rec === null) throw util.fail(404, 'That check has no kitchen order (nothing was sent to the kitchen).', 'not_found', { param: 'check' });
  L('lib_outlets').mustSee(ctx, rec.getString('outlet'));
  return rec;
}

/* ------------------------------------------------------------- the fire */

function newId() {
  return $security.randomStringWithAlphabet(15, ID_ALPHABET);
}

/** The station a line or part cooks at: its own when active at the outlet, else the outlet default. */
function stationPicker(app, outletId) {
  const menu = L('lib_menu');
  const all = menu.stationsAll(app);
  const dflt = menu.defaultStation(outletId, all);
  return (s) => (s && all[s] && all[s].outlet === outletId && all[s].active && all[s].kind !== 'expo' ? s : dflt);
}

/** Modifier labels the kitchen reads (set-meal parts are their own items). */
function modsOf(mods) {
  const out = [];
  for (const m of mods || []) {
    if (!m || (typeof m.item === 'string' && m.item !== '')) continue;
    const label = String(m.kitchen_label || m.name || '').trim();
    if (label === '') continue;
    out.push({ label: label, qty: Number(m.qty) > 1 ? Number(m.qty) : 1 });
  }
  return out;
}

/** Allergen codes of menu items (set-meal parts carry their own). */
function itemAllergens(app, itemIds) {
  const out = {};
  if (itemIds.length === 0) return out;
  const q = inList(itemIds, 'i');
  for (const r of u().rows(app, 'SELECT id, allergens FROM menu_items WHERE id IN (' + q.sql + ')', { id: '', allergens: '' }, q.bind)) {
    try {
      out[r.id] = JSON.parse(r.allergens || '[]') || [];
    } catch {
      out[r.id] = [];
    }
  }
  return out;
}

/**
 * check.fired: one ticket per station of this fire, one kitchen item per
 * sent line and per set-meal part. Runs inside the register's fire
 * transaction (ctx.app is its handle); a line already in the kitchen is
 * never added twice.
 */
function onFire(ctx, payload) {
  const util = u();
  const app = ctx.app;
  const check = payload && payload.check ? payload.check : null;
  const lines = payload && Array.isArray(payload.lines) ? payload.lines : [];
  if (check === null || lines.length === 0) return { tickets: [] };
  if (check.training === true) return { tickets: [], skipped: 'training' };
  const outletId = check.outlet;
  const stationOf = stationPicker(app, outletId);
  const pace = L('lib_days').settingsOf(app, outletId).pace === true;
  const nowMs = Date.now();

  // Lines already in the kitchen (a repeated event) are left alone.
  const known = {};
  const q = inList(
    lines.map((l) => l.id),
    'l',
  );
  for (const r of util.rows(app, 'SELECT line FROM kitchen_items WHERE line IN (' + q.sql + ')', { line: '' }, q.bind)) known[r.line] = true;
  // A line without a menu item (a delivery fee) is never cooked.
  const fresh = lines.filter((l) => known[l.id] !== true && l.state !== 'void' && typeof l.item === 'string' && l.item !== '');
  if (fresh.length === 0) return { tickets: [] };

  const partItems = [];
  for (const l of fresh) for (const p of l.parts || []) if (p && p.item && partItems.indexOf(p.item) < 0) partItems.push(p.item);
  const partAllergens = itemAllergens(app, partItems);

  // Entries: the line itself, then each part.
  const entries = [];
  let firedMs = 0;
  for (const l of fresh) {
    const lineFired = msOf(l.fired_at) || nowMs;
    if (firedMs === 0 || lineFired < firedMs) firedMs = lineFired;
    const startMs = msOf(l.fire_at);
    entries.push({
      line: l.id,
      part: '',
      item: l.item || '',
      station: stationOf(l.station),
      name: l.kitchen_name || l.name || '',
      qty: l.qty || 1,
      mods: modsOf(l.mods),
      note: l.note || '',
      allergens: Array.isArray(l.allergens) ? l.allergens : [],
      allergy: allergyOf(l.allergy),
      seat: l.seat || 0,
      course: l.course || '',
      prep_min: l.prep_min || 0,
      fired: lineFired,
      start: startMs > lineFired ? startMs : 0,
      sort: (l.sort || 0) * 10,
    });
    (l.parts || []).forEach((p, i) => {
      if (!p || !p.item) return;
      entries.push({
        line: l.id,
        part: String(i + 1),
        item: p.item,
        station: stationOf(p.station),
        name: p.kitchen_name || p.name || '',
        qty: (l.qty || 1) * (Number(p.qty) > 0 ? Number(p.qty) : 1),
        mods: [],
        note: '',
        allergens: partAllergens[p.item] || [],
        allergy: allergyOf(l.allergy),
        seat: l.seat || 0,
        course: l.course || p.course || '',
        prep_min: Number(p.prep_min) || 0,
        fired: lineFired,
        start: -1,
        sort: (l.sort || 0) * 10 + i + 1,
      });
    });
  }

  // Parts finish with the longest dish of their course in this fire.
  const longest = {};
  for (const e of entries) longest[e.course] = Math.max(longest[e.course] || 0, e.prep_min);
  for (const e of entries) {
    if (e.start !== -1) continue;
    const at = e.fired + Math.max(0, (longest[e.course] || 0) - e.prep_min) * 60000;
    e.start = pace && at > e.fired ? at : 0;
  }

  const order = orderFor(app, check, firedMs);
  const fire = newId().slice(0, 12);
  const byStation = {};
  const stationOrder = [];
  for (const e of entries) {
    const key = e.station || '';
    if (byStation[key] === undefined) {
      byStation[key] = [];
      stationOrder.push(key);
    }
    byStation[key].push(e);
  }
  const made = [];
  for (const st of stationOrder) {
    const group = byStation[st];
    const courses = [];
    for (const e of group) if (courses.indexOf(e.course) < 0) courses.push(e.course);
    const t = util.newRecord(app, 'kitchen_tickets');
    t.set('outlet', outletId);
    t.set('check', check.id);
    t.set('station', st);
    t.set('day', check.day || L('lib_outlets').today(app, outletId));
    t.set('number', check.number || 0);
    t.set('table_label', util.clip(check.table_label || '', 40));
    t.set('name', util.clip(check.name || '', 120));
    t.set('mode', check.mode || '');
    t.set('staff_name', util.clip(check.staff_name || '', 120));
    t.set('course', courses.length === 1 ? courses[0] : '');
    t.set('note', util.clip(check.note || '', 300));
    t.set('fire', fire);
    t.set('round', order.getInt('round'));
    t.set('fired_at', new Date(firedMs).toISOString());
    t.set('status', 'open');
    t.set('rush', false);
    app.save(t);
    for (const e of group) {
      const it = util.newRecord(app, 'kitchen_items');
      it.set('ticket', t.id);
      it.set('line', e.line);
      it.set('part', e.part);
      it.set('item', e.item);
      it.set('name', util.clip(e.name, 160));
      it.set('qty', e.qty);
      it.set('mods', e.mods);
      it.set('note', util.clip(e.note, 300));
      it.set('allergens', e.allergens);
      it.set('allergy', e.allergy);
      it.set('seat', e.seat);
      it.set('course', e.course);
      it.set('prep_min', e.prep_min);
      it.set('sort', e.sort);
      it.set('state', 'open');
      if (e.start > 0) it.set('paced_until', new Date(e.start).toISOString());
      app.save(it);
    }
    made.push(t.id);
  }
  return { tickets: made, order: order.id };
}

/** The check's kitchen order, made or moved into a new round by this fire. */
function orderFor(app, check, firedMs) {
  const util = u();
  let o = orderOf(app, check.id);
  const at = new Date(firedMs).toISOString();
  if (o === null) {
    o = util.newRecord(app, 'kitchen_orders');
    o.set('outlet', check.outlet);
    o.set('check', check.id);
    o.set('round', 1);
    o.set('status', 'preparing');
    o.set('first_fired_at', at);
  } else if (o.getString('status') !== 'preparing') {
    o.set('round', o.getInt('round') + 1);
    o.set('status', 'preparing');
    o.set('ready_at', '');
    o.set('ready_by', '');
    o.set('served_at', '');
    o.set('collected_at', '');
  }
  o.set('day', check.day || '');
  o.set('number', check.number || 0);
  o.set('mode', check.mode || '');
  o.set('fired_at', at);
  app.save(o);
  return o;
}

/* --------------------------------------------------------------- voids */

/**
 * check.voided: the voided lines' kitchen items show VOID (struck through).
 * A part of a line's quantity voided is a new line on the register's side
 * (the rest keeps the old one): its kitchen items lose that quantity and a
 * VOID item with it appears under them.
 */
function onVoided(ctx, payload) {
  const util = u();
  const app = ctx.app;
  const check = payload && payload.check ? payload.check : null;
  const lines = payload && Array.isArray(payload.lines) ? payload.lines : [];
  if (check === null) return { items: 0 };
  const now = util.nowIso();
  let n = 0;
  for (const l of lines) {
    if (!l || l.state !== 'void') continue;
    const items = util.findMany(app, 'kitchen_items', 'line = {:l}', 'sort', 0, { l: l.id });
    if (items.length > 0) {
      for (const it of items) {
        if (it.getString('state') === 'void') continue;
        it.set('state', 'void');
        it.set('voided_at', now);
        app.save(it);
        n++;
      }
      continue;
    }
    if (!l.fired_at) continue;
    // A part of the quantity: the rest is the line with the same place on the check.
    const rest = util.findOne(app, 'check_lines', "check = {:c} && id != {:id} && sort = {:s} && item = {:i} && fired_at = {:f} && state != 'void'", { c: check.id, id: l.id, s: l.sort || 0, i: l.item || '', f: l.fired_at });
    if (rest === null) continue;
    const parts = l.parts || [];
    for (const it of util.findMany(app, 'kitchen_items', 'line = {:l}', 'sort', 0, { l: rest.id })) {
      const idx = it.getString('part') === '' ? -1 : Number(it.getString('part')) - 1;
      const per = idx >= 0 && parts[idx] && Number(parts[idx].qty) > 0 ? Number(parts[idx].qty) : 1;
      if (it.getString('state') !== 'void') {
        it.set('qty', Math.max(0, rest.getInt('qty') * per));
        app.save(it);
      }
      const v = util.newRecord(app, 'kitchen_items');
      for (const f of ['ticket', 'part', 'item', 'name', 'mods', 'note', 'allergens', 'allergy', 'seat', 'course', 'prep_min', 'paced_until']) v.set(f, it.get(f));
      v.set('line', l.id);
      v.set('qty', (l.qty || 1) * per);
      v.set('sort', it.getInt('sort'));
      v.set('state', 'void');
      v.set('voided_at', now);
      app.save(v);
      n++;
    }
  }
  return { items: n };
}

/* ------------------------------------------------------- done and ready */

/**
 * After items changed: the lines whose kitchen items are now all done (or
 * void, at least one done) go ready on the check (lib_checks.linesReady).
 * Lines that were cooking and are ready now are told to other modules, per
 * check: kitchen.ready { check, station, lines }. Answers the ids made ready.
 */
function linesAfter(ctx, lineIds, at, station) {
  const util = u();
  const app = ctx.app;
  const ids = lineIds.filter((x, i) => x && lineIds.indexOf(x) === i);
  if (ids.length === 0) return [];
  const q = inList(ids, 'l');
  const state = {};
  for (const r of util.rows(app, 'SELECT line, state FROM kitchen_items WHERE line IN (' + q.sql + ')', { line: '', state: '' }, q.bind)) {
    if (state[r.line] === undefined) state[r.line] = { open: 0, done: 0 };
    if (r.state === 'open') state[r.line].open++;
    else if (r.state === 'done') state[r.line].done++;
  }
  const ready = ids.filter((id) => state[id] !== undefined && state[id].open === 0 && state[id].done > 0);
  if (ready.length === 0) return ready;
  // Only lines still cooking on the check change now (a repeated tap tells nobody twice).
  const rq = inList(ready, 'r');
  const byCheck = {};
  const checks = [];
  for (const r of util.rows(app, "SELECT id, [[check]] AS chk FROM check_lines WHERE id IN (" + rq.sql + ") AND state = 'fired'", { id: '', chk: '' }, rq.bind)) {
    if (byCheck[r.chk] === undefined) {
      byCheck[r.chk] = [];
      checks.push(r.chk);
    }
    byCheck[r.chk].push(r.id);
  }
  L('lib_checks').linesReady(app, ready, at);
  for (const c of checks) {
    const rec = util.byId(app, 'checks', c);
    if (rec === null) continue;
    L('lib_events').emit(ctx, 'kitchen.ready', { check: L('lib_checks').summary(rec), station: station || '', lines: byCheck[c] });
  }
  return ready;
}

/** order.ready { check }: the whole order of a check is ready (inside the caller's transaction). */
function orderReady(ctx, checkId) {
  const rec = u().byId(ctx.app, 'checks', checkId || '');
  if (rec === null) return;
  L('lib_events').emit(ctx, 'order.ready', { check: L('lib_checks').summary(rec) });
}

/** Lines ready on their check become served (the expo's Ready, or bump when the outlet serves on bump): the register's lib_checks.linesServed. */
function serveLines(app, lineIds, at) {
  const ids = lineIds.filter((x, i) => x && lineIds.indexOf(x) === i);
  if (ids.length === 0) return 0;
  return L('lib_checks').linesServed(app, ids, at || u().nowIso());
}

/**
 * After items went back to cooking (a recall, an item unticked): their lines
 * are cooking again on the check (lib_checks.linesUnready). Answers the count.
 */
function unreadyLines(app, lineIds) {
  const ids = lineIds.filter((x, i) => x && lineIds.indexOf(x) === i);
  if (ids.length === 0) return 0;
  return L('lib_checks').linesUnready(app, ids);
}

/* ------------------------------------------------- the check moves on */

/** A guest allergy as { codes, note }, or null when nothing is marked. */
function allergyOf(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const codes = Array.isArray(v.codes) ? v.codes.map((c) => String(c || '')).filter((c) => c !== '') : [];
  const note = typeof v.note === 'string' ? v.note : '';
  return codes.length === 0 && note === '' ? null : { codes: codes, note: note };
}

/** Rewrite the headers of a check's tickets (and its order's type) from the check as it is now. */
function retitle(app, check, fields) {
  const util = u();
  let n = 0;
  for (const t of util.findMany(app, 'kitchen_tickets', 'check = {:c}', 'fired_at', 0, { c: check.id })) {
    let changed = false;
    for (const f of fields) {
      const v = util.clip(String(check[f] || ''), f === 'table_label' ? 40 : 120);
      if (t.getString(f) === v) continue;
      t.set(f, v);
      changed = true;
    }
    if (!changed) continue;
    app.save(t);
    n++;
  }
  if (fields.indexOf('mode') >= 0) {
    const o = orderOf(app, check.id);
    if (o !== null && o.getString('mode') !== (check.mode || '')) {
      o.set('mode', check.mode || '');
      app.save(o);
    }
  }
  return n;
}

/** check.moved: the tickets show the new table (and the new order type: a counter order seated at a table eats in). */
function onMoved(ctx, payload) {
  const check = payload && payload.check ? payload.check : null;
  if (check === null) return { tickets: 0 };
  return { tickets: retitle(ctx.app, check, ['table_label', 'name', 'mode']) };
}

/** check.transferred: a new server on the tickets (lines moved to another check keep their tickets). */
function onTransferred(ctx, payload) {
  const check = payload && payload.check ? payload.check : null;
  if (check === null || payload.kind !== 'staff') return { tickets: 0 };
  return { tickets: retitle(ctx.app, check, ['staff_name']) };
}

/**
 * check.merged: the merged checks' tickets and kitchen order join the check
 * they were merged into (its number, table and server); food still cooking
 * joins that order's current round, and the order board shows one number.
 */
function onMerged(ctx, payload) {
  const util = u();
  const app = ctx.app;
  const check = payload && payload.check ? payload.check : null;
  const from = payload && Array.isArray(payload.from) ? payload.from : [];
  if (check === null || from.length === 0) return { tickets: 0 };
  let target = orderOf(app, check.id);
  let moved = 0;
  let firstMs = 0;
  for (const src of from) {
    if (!src || !src.id) continue;
    const theirs = orderOf(app, src.id);
    if (theirs !== null) {
      const fms = msOf(theirs.getString('first_fired_at'));
      if (fms > 0 && (firstMs === 0 || fms < firstMs)) firstMs = fms;
      if (target === null) {
        theirs.set('check', check.id);
        theirs.set('number', check.number || 0);
        theirs.set('mode', check.mode || '');
        app.save(theirs);
        target = theirs;
      }
    }
    const round = target !== null ? target.getInt('round') : 1;
    for (const t of util.findMany(app, 'kitchen_tickets', 'check = {:c}', 'fired_at', 0, { c: src.id })) {
      t.set('check', check.id);
      t.set('number', check.number || 0);
      if (t.getString('status') === 'open') t.set('round', round);
      app.save(t);
      moved++;
    }
    if (theirs !== null && target !== null && theirs.id !== target.id) app.delete(theirs);
  }
  if (target !== null) {
    if (firstMs > 0 && (msOf(target.getString('first_fired_at')) === 0 || firstMs < msOf(target.getString('first_fired_at')))) {
      target.set('first_fired_at', new Date(firstMs).toISOString());
      app.save(target);
    }
    retitle(app, check, ['table_label', 'name', 'staff_name']);
    syncOrder(ctx, check.id, util.nowIso());
  }
  return { tickets: moved };
}

/** check.allergy: an allergy marked after the food was sent reaches the items on the screens. */
function onAllergy(ctx, payload) {
  const util = u();
  const app = ctx.app;
  const lines = payload && Array.isArray(payload.lines) ? payload.lines : [];
  let n = 0;
  for (const l of lines) {
    if (!l || !l.id) continue;
    const a = allergyOf(l.allergy);
    for (const it of util.findMany(app, 'kitchen_items', 'line = {:l}', 'sort', 0, { l: l.id })) {
      it.set('allergy', a);
      app.save(it);
      n++;
    }
  }
  return { items: n };
}

/**
 * Keep the order's state in step with its tickets (open tickets: preparing;
 * all bumped: ready when the stations decide, and order.ready is emitted).
 */
function syncOrder(ctx, checkId, at) {
  const app = ctx.app;
  const o = orderOf(app, checkId);
  if (o === null) return null;
  const open = u().count(app, "SELECT COUNT(*) AS n FROM kitchen_tickets WHERE [[check]] = {:c} AND round = {:r} AND status = 'open'", { c: checkId, r: o.getInt('round') });
  const status = o.getString('status');
  if (open > 0) {
    if (status !== 'preparing') {
      o.set('status', 'preparing');
      o.set('ready_at', '');
      o.set('ready_by', '');
      o.set('served_at', '');
      o.set('collected_at', '');
      app.save(o);
    }
    return o;
  }
  if (status === 'preparing' && settingsOf(app, o.getString('outlet')).ready_by === 'stations') {
    o.set('status', 'ready');
    o.set('ready_at', at);
    o.set('ready_by', 'stations');
    app.save(o);
    orderReady(ctx, o.getString('check'));
  }
  return o;
}

/** Mark a ticket's open items done and close it (inside a transaction). Answers the line ids touched. */
function closeTicket(app, t, at, by) {
  const items = u().findMany(app, 'kitchen_items', 'ticket = {:t}', 'sort', 0, { t: t.id });
  const lines = [];
  for (const it of items) {
    lines.push(it.getString('line'));
    if (it.getString('state') !== 'open') continue;
    it.set('state', 'done');
    it.set('done_at', at);
    it.set('done_by_bump', true);
    app.save(it);
  }
  t.set('status', 'done');
  t.set('done_at', at);
  t.set('secs', Math.max(0, Math.round((msOf(at) - msOf(t.getString('fired_at'))) / 1000)));
  t.set('done_by', u().clip(by || '', 120));
  app.save(t);
  return lines;
}

/* ------------------------------------------------------------ contract */

/** Is a check's food ready? Per station: items done out of items sent (voids aside). */
function readyOf(app, checkId) {
  const rows = u().rows(
    app,
    "SELECT kt.station AS station, ki.state AS state FROM kitchen_items ki JOIN kitchen_tickets kt ON kt.id = ki.ticket JOIN check_lines cl ON cl.id = ki.line WHERE cl.[[check]] = {:c} AND ki.state != 'void'",
    { station: '', state: '' },
    { c: checkId || '' },
  );
  const by = {};
  const order = [];
  for (const r of rows) {
    if (by[r.station] === undefined) {
      by[r.station] = { station: r.station, done: 0, total: 0 };
      order.push(r.station);
    }
    by[r.station].total++;
    if (r.state === 'done') by[r.station].done++;
  }
  const stations = order.map((s) => by[s]);
  return { ready: stations.length > 0 && stations.every((s) => s.done === s.total), stations: stations };
}

/** Ticket times (fired to done) by station over trading days from..to, for reports. */
function times(app, outletId, from, to) {
  const util = u();
  const rows = util.rows(
    app,
    "SELECT kt.station AS station, COALESCE(s.name, '') AS name, kt.secs AS secs, kt.fired_at AS fired_at FROM kitchen_tickets kt LEFT JOIN stations s ON s.id = kt.station WHERE kt.outlet = {:o} AND kt.status = 'done' AND kt.day >= {:f} AND kt.day <= {:t} ORDER BY kt.station, kt.secs",
    { station: '', name: '', secs: 0, fired_at: '' },
    { o: outletId, f: from, t: to },
  );
  const zone = util.zoneOf(app, outletId);
  const by = {};
  const order = [];
  const hours = {};
  for (const r of rows) {
    if (by[r.station] === undefined) {
      by[r.station] = { station: r.station, name: r.name, list: [] };
      order.push(r.station);
    }
    by[r.station].list.push(r.secs);
    const h = util.localAt(zone, msOf(r.fired_at)).hour;
    if (hours[h] === undefined) hours[h] = { hour: h, tickets: 0, total: 0 };
    hours[h].tickets++;
    hours[h].total += r.secs;
  }
  const pick = (list, p) => (list.length === 0 ? 0 : list[Math.min(list.length - 1, Math.floor(p * (list.length - 1) + 0.5))]);
  const stations = order.map((k) => {
    const list = by[k].list;
    const sum = list.reduce((a, b) => a + b, 0);
    return { station: k, name: by[k].name, tickets: list.length, avg_secs: list.length > 0 ? Math.round(sum / list.length) : 0, median_secs: pick(list, 0.5), p90_secs: pick(list, 0.9), max_secs: list.length > 0 ? list[list.length - 1] : 0 };
  });
  const all = rows.map((r) => r.secs);
  all.sort((a, b) => a - b);
  return {
    outlet: outletId,
    from: from,
    to: to,
    tickets: all.length,
    avg_secs: all.length > 0 ? Math.round(all.reduce((a, b) => a + b, 0) / all.length) : 0,
    median_secs: pick(all, 0.5),
    stations: stations,
    by_hour: Object.keys(hours)
      .map((h) => hours[h])
      .sort((a, b) => a.hour - b.hour)
      .map((h) => ({ hour: h.hour, tickets: h.tickets, avg_secs: Math.round(h.total / h.tickets) })),
  };
}

module.exports = {
  MODES: MODES,
  DEFAULTS: DEFAULTS,
  msOf: msOf,
  pb: pb,
  iso: iso,
  inList: inList,
  settingsOf: settingsOf,
  thresholdsOf: thresholdsOf,
  allergenNames: allergenNames,
  courseNames: courseNames,
  stationsOf: stationsOf,
  stationRef: stationRef,
  stationPicker: stationPicker,
  ticketRef: ticketRef,
  orderOf: orderOf,
  orderRef: orderRef,
  onFire: onFire,
  onVoided: onVoided,
  onMoved: onMoved,
  onTransferred: onTransferred,
  onMerged: onMerged,
  onAllergy: onAllergy,
  allergyOf: allergyOf,
  linesAfter: linesAfter,
  orderReady: orderReady,
  serveLines: serveLines,
  unreadyLines: unreadyLines,
  syncOrder: syncOrder,
  closeTicket: closeTicket,
  readyOf: readyOf,
  times: times,
};
