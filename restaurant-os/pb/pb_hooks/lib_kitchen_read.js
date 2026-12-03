/// <reference path="../pb_data/types.d.ts" />
/**
 * Kitchen reads: one read per screen (BUILD_SPEC 12).
 *
 *   kitchen.board     a station screen (open tickets in fire order, rush
 *                     first; all-day counts fired and held apart; today's
 *                     counts) or the expo (orders with each station's mark)
 *   kitchen.all-day   the all-day counts alone
 *   kitchen.recent    the last 10 bumped tickets of a station (or orders of
 *                     the expo) for recall
 *   kitchen.ticket    one ticket (the printed chit)
 *   kitchen.check     one check in the kitchen: readyOf and its tickets
 *   kitchen.overview  every station at a glance (the back office)
 *   kitchen.times     ticket times by station (reports)
 *   kitchen.settings  the outlet's kitchen settings
 *   board.orders      the order board: numbers preparing and ready
 *
 * Tickets carry the check's current table, name and status (a table move
 * or a void shows at once); timestamps are ISO text.
 */

const EXPO_READY_MIN = 60;
const BOARD_PREPARING_H = 6;
const RECENT = 10;

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}
function K() {
  return L('lib_kitchen');
}

const TICKET_COLS =
  'kt.id AS id, kt.[[check]] AS chk, kt.station AS station, kt.number AS number, kt.table_label AS table_label, kt.name AS name, kt.mode AS mode, kt.staff_name AS staff_name, kt.course AS course, kt.note AS note, kt.fire AS fire, kt.round AS round, kt.fired_at AS fired_at, kt.done_at AS done_at, kt.status AS status, kt.rush AS rush, kt.recalled_at AS recalled_at, kt.secs AS secs, kt.printed_at AS printed_at, kt.done_by AS done_by';
const TICKET_SHAPE = { id: '', chk: '', station: '', number: 0, table_label: '', name: '', mode: '', staff_name: '', course: '', note: '', fire: '', round: 0, fired_at: '', done_at: '', status: '', rush: false, recalled_at: '', secs: 0, printed_at: '', done_by: '' };
const ITEM_SHAPE = { id: '', ticket: '', line: '', part: '', item: '', name: '', qty: 0, mods: '', note: '', allergens: '', allergy: '', seat: 0, course: '', prep_min: 0, sort: 0, state: '', done_at: '', paced_until: '', voided_at: '' };

function parse(text, dflt) {
  if (text === '' || text === null || text === undefined) return dflt;
  try {
    const v = JSON.parse(text);
    return v === null ? dflt : v;
  } catch {
    return dflt;
  }
}

/** Ticket rows with their items and the check as it is now, as the screens read them. */
function ticketViews(app, rows, stationNames) {
  const util = u();
  const k = K();
  if (rows.length === 0) return [];
  const q = k.inList(
    rows.map((r) => r.id),
    't',
  );
  const items = {};
  for (const r of util.rows(app, 'SELECT id, ticket, line, part, item, name, qty, mods, note, allergens, COALESCE(allergy, \'null\') AS allergy, seat, course, prep_min, sort, state, done_at, paced_until, voided_at FROM kitchen_items WHERE ticket IN (' + q.sql + ') ORDER BY sort, created', ITEM_SHAPE, q.bind)) {
    if (items[r.ticket] === undefined) items[r.ticket] = [];
    items[r.ticket].push({
      id: r.id,
      line: r.line,
      part: r.part,
      item: r.item,
      name: r.name,
      qty: r.qty,
      mods: parse(r.mods, []),
      note: r.note,
      allergens: parse(r.allergens, []),
      allergy: k.allergyOf(parse(r.allergy, null)),
      seat: r.seat,
      course: r.course,
      prep_min: r.prep_min,
      state: r.state,
      done_at: k.iso(r.done_at),
      paced_until: k.iso(r.paced_until),
      voided_at: k.iso(r.voided_at),
    });
  }
  const checkIds = [];
  for (const r of rows) if (r.chk !== '' && checkIds.indexOf(r.chk) < 0) checkIds.push(r.chk);
  const checks = {};
  if (checkIds.length > 0) {
    const c = k.inList(checkIds, 'c');
    for (const r of util.rows(app, 'SELECT id, number, table_label, name, status, merged_into FROM checks WHERE id IN (' + c.sql + ')', { id: '', number: 0, table_label: '', name: '', status: '', merged_into: '' }, c.bind)) checks[r.id] = r;
    const into = Object.keys(checks)
      .map((id) => checks[id].merged_into)
      .filter((x) => x !== '' && checks[x] === undefined);
    if (into.length > 0) {
      const m = k.inList(into, 'm');
      for (const r of util.rows(app, 'SELECT id, number, table_label, name, status, merged_into FROM checks WHERE id IN (' + m.sql + ')', { id: '', number: 0, table_label: '', name: '', status: '', merged_into: '' }, m.bind)) checks[r.id] = r;
    }
  }
  return rows.map((r) => {
    let c = checks[r.chk] || null;
    if (c !== null && c.status === 'merged' && c.merged_into !== '' && checks[c.merged_into] !== undefined) c = checks[c.merged_into];
    return {
      id: r.id,
      check: c !== null ? c.id : r.chk,
      check_status: c !== null ? c.status : '',
      number: c !== null ? c.number : r.number,
      table_label: c !== null ? c.table_label : r.table_label,
      name: c !== null ? c.name : r.name,
      mode: r.mode,
      staff_name: r.staff_name,
      course: r.course,
      note: r.note,
      station: r.station,
      station_name: stationNames[r.station] || '',
      fire: r.fire,
      round: r.round,
      fired_at: k.iso(r.fired_at),
      done_at: k.iso(r.done_at),
      status: r.status,
      rush: r.rush,
      recalled_at: k.iso(r.recalled_at),
      printed_at: k.iso(r.printed_at),
      secs: r.secs,
      done_by: r.done_by,
      items: items[r.id] || [],
    };
  });
}

/** { station id: name } of an outlet (removed ones too: old tickets keep their names). */
function stationNames(app, outletId) {
  const out = {};
  for (const r of u().rows(app, 'SELECT id, name FROM stations WHERE outlet = {:o}', { id: '', name: '' }, { o: outletId })) out[r.id] = r.name;
  return out;
}

/** What the screens need besides the tickets. */
function meta(app, outlet) {
  const k = K();
  const s = k.settingsOf(app, outlet.id);
  return {
    outlet: { id: outlet.id, name: outlet.getString('name') },
    stations: k.stationsOf(app, outlet.id),
    thresholds: k.thresholdsOf(app, outlet.id),
    settings: { ready_by: s.ready_by, serve_on_bump: s.serve_on_bump, chime: s.chime, board_dwell_min: s.board_dwell_min, show_dish_allergens: s.show_dish_allergens },
    allergens: k.allergenNames(app, outlet.id),
    courses: k.courseNames(app),
    now: new Date().toISOString(),
  };
}

/* ------------------------------------------------------------- all-day */

/**
 * All-day counts at a station (or every station): sent and not done, and on
 * checks not sent yet. Only kitchen-routed lines count: a line without a
 * menu item (a delivery fee) never goes to a station.
 */
function allDay(app, outletId, stationId) {
  const util = u();
  const k = K();
  const fired = {};
  const held = {};
  const order = [];
  const add = (bucket, name, n) => {
    if (name === '' || n <= 0) return;
    if (fired[name] === undefined && held[name] === undefined) order.push(name);
    bucket[name] = (bucket[name] || 0) + n;
  };
  const bind = { o: outletId };
  let sql = "SELECT ki.name AS name, CAST(COALESCE(SUM(ki.qty), 0) AS INTEGER) AS n FROM kitchen_items ki JOIN kitchen_tickets kt ON kt.id = ki.ticket WHERE kt.outlet = {:o} AND kt.status = 'open' AND ki.state = 'open'";
  if (stationId !== '') {
    sql += ' AND kt.station = {:s}';
    bind.s = stationId;
  }
  for (const r of util.rows(app, sql + ' GROUP BY ki.name', { name: '', n: 0 }, bind)) add(fired, r.name, r.n);
  const stationOf = k.stationPicker(app, outletId);
  const rows = util.rows(
    app,
    "SELECT cl.station AS station, cl.kitchen_name AS kitchen_name, cl.name AS name, cl.qty AS qty, cl.parts AS parts FROM check_lines cl JOIN checks c ON c.id = cl.[[check]] WHERE c.outlet = {:o} AND c.status = 'open' AND c.training != TRUE AND c.agent_draft != TRUE AND cl.state = 'held' AND cl.item != ''",
    { station: '', kitchen_name: '', name: '', qty: 0, parts: '' },
    { o: outletId },
  );
  for (const r of rows) {
    if (stationId === '' || stationOf(r.station) === stationId) add(held, r.kitchen_name || r.name, r.qty);
    for (const p of parse(r.parts, [])) {
      if (!p || !p.item) continue;
      if (stationId === '' || stationOf(p.station) === stationId) add(held, p.kitchen_name || p.name || '', r.qty * (Number(p.qty) > 0 ? Number(p.qty) : 1));
    }
  }
  const items = order.map((name) => ({ name: name, fired: fired[name] || 0, held: held[name] || 0 }));
  items.sort((a, b) => b.fired - a.fired || b.held - a.held || (a.name < b.name ? -1 : 1));
  return { items: items, fired: items.reduce((s, x) => s + x.fired, 0), held: items.reduce((s, x) => s + x.held, 0) };
}

/** Today's figures of a station (or all): tickets done and their average time. */
function today(app, outletId, stationId) {
  const util = u();
  const bind = { o: outletId, d: L('lib_outlets').today(app, outletId) };
  let sql = "SELECT COUNT(*) AS n, CAST(COALESCE(AVG(secs), 0) AS INTEGER) AS avg FROM kitchen_tickets WHERE outlet = {:o} AND status = 'done' AND day = {:d}";
  if (stationId !== '') {
    sql += ' AND station = {:s}';
    bind.s = stationId;
  }
  const r = util.one(app, sql, { n: 0, avg: 0 }, bind);
  return { done_today: r !== null ? r.n : 0, avg_secs: r !== null ? r.avg : 0 };
}

/* --------------------------------------------------------------- board */

function stationView(ctx, outlet, stationId, onlyRush) {
  const util = u();
  const app = ctx.app;
  const bind = { o: outlet.id };
  let where = "kt.outlet = {:o} AND kt.status = 'open'";
  if (stationId !== '') {
    where += ' AND kt.station = {:s}';
    bind.s = stationId;
  }
  const all = util.rows(app, 'SELECT ' + TICKET_COLS + ' FROM kitchen_tickets kt WHERE ' + where + ' ORDER BY kt.rush DESC, kt.fired_at, kt.created', TICKET_SHAPE, bind);
  const names = stationNames(app, outlet.id);
  const tickets = ticketViews(
    app,
    onlyRush ? all.filter((r) => r.rush) : all,
    names,
  );
  const m = meta(app, outlet);
  const redMs = m.thresholds.red_min * 60000;
  const now = Date.now();
  const late = all.filter((r) => now - K().msOf(r.fired_at) >= redMs).length;
  const st = stationId !== '' ? m.stations.filter((s) => s.id === stationId)[0] || { id: stationId, name: names[stationId] || '', kind: 'prep', print: false } : null;
  return Object.assign(m, {
    view: 'station',
    station: st,
    tickets: tickets,
    all_day: allDay(app, outlet.id, stationId),
    counts: Object.assign({ open: all.length, rush: all.filter((r) => r.rush).length, late: late }, today(app, outlet.id, stationId)),
  });
}

/** The orders the expo follows: cooking, or ready and not served yet (for an hour). */
function expoOrders(app, outlet, names) {
  const util = u();
  const k = K();
  const since = k.pb(Date.now() - EXPO_READY_MIN * 60000);
  const orders = util.rows(
    app,
    "SELECT o.id AS id, o.[[check]] AS chk, o.number AS number, o.mode AS mode, o.status AS status, o.round AS round, o.fired_at AS fired_at, o.ready_at AS ready_at, o.ready_by AS ready_by, o.served_at AS served_at FROM kitchen_orders o WHERE o.outlet = {:o} AND (o.status = 'preparing' OR (o.status = 'ready' AND o.served_at = '' AND o.ready_at > {:since}))",
    { id: '', chk: '', number: 0, mode: '', status: '', round: 0, fired_at: '', ready_at: '', ready_by: '', served_at: '' },
    { o: outlet.id, since: since },
  );
  if (orders.length === 0) return [];
  const q = k.inList(
    orders.map((o) => o.chk),
    'c',
  );
  const rows = util.rows(app, 'SELECT ' + TICKET_COLS + ' FROM kitchen_tickets kt WHERE kt.[[check]] IN (' + q.sql + ') ORDER BY kt.fired_at, kt.created', TICKET_SHAPE, q.bind);
  const roundOf = {};
  for (const o of orders) roundOf[o.chk] = o.round;
  const tickets = ticketViews(
    app,
    rows.filter((r) => roundOf[r.chk] === r.round),
    names,
  );
  const chkOf = {};
  for (const r of rows) chkOf[r.id] = r.chk;
  const byOrder = {};
  for (const t of tickets) {
    const key = chkOf[t.id];
    if (byOrder[key] === undefined) byOrder[key] = [];
    byOrder[key].push(t);
  }
  const out = [];
  for (const o of orders) {
    const ts = byOrder[o.chk] || [];
    if (ts.length === 0) continue;
    const first = ts[0];
    const stations = [];
    for (const t of ts) {
      let s = stations.filter((x) => x.station === t.station)[0];
      if (s === undefined) {
        s = { station: t.station, name: t.station_name, open: 0, done: 0, done_at: '' };
        stations.push(s);
      }
      if (t.status === 'open') s.open++;
      else {
        s.done++;
        if (t.done_at > s.done_at) s.done_at = t.done_at;
      }
    }
    out.push({
      id: o.id,
      check: first.check,
      check_status: first.check_status,
      number: first.number,
      table_label: first.table_label,
      name: first.name,
      mode: o.mode,
      staff_name: first.staff_name,
      note: first.note,
      status: o.status,
      round: o.round,
      rush: ts.some((t) => t.rush && t.status === 'open'),
      fired_at: ts.reduce((m, t) => (m === '' || t.fired_at < m ? t.fired_at : m), ''),
      ready_at: k.iso(o.ready_at),
      done: ts.every((t) => t.status === 'done'),
      stations: stations,
      tickets: ts,
    });
  }
  out.sort((a, b) => (a.rush === b.rush ? (a.fired_at < b.fired_at ? -1 : a.fired_at > b.fired_at ? 1 : 0) : a.rush ? -1 : 1));
  return out;
}

function expoView(ctx, outlet) {
  const app = ctx.app;
  const names = stationNames(app, outlet.id);
  const m = meta(app, outlet);
  const orders = expoOrders(app, outlet, names);
  const now = Date.now();
  const redMs = m.thresholds.red_min * 60000;
  return Object.assign(m, {
    view: 'expo',
    station: null,
    orders: orders,
    all_day: allDay(app, outlet.id, ''),
    counts: Object.assign({ open: orders.filter((o) => !o.done).length, rush: orders.filter((o) => o.rush).length, late: orders.filter((o) => !o.done && now - K().msOf(o.fired_at) >= redMs).length }, today(app, outlet.id, '')),
  });
}

/** kitchen.board: one read for a station screen (station, or every station) or the expo (view expo). */
function boardOp(ctx, p) {
  const util = u();
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const stationRef = util.str(p, 'station', '');
  const view = util.oneOf(p, 'view', ['station', 'expo'], 'station');
  if (view === 'expo') return expoView(ctx, outlet);
  const station = stationRef !== '' ? K().stationRef(ctx.app, outlet.id, stationRef).id : '';
  return stationView(ctx, outlet, station, util.bool(p, 'rush', false));
}

/** kitchen.all-day: what is on order at a station (or all), sent and not done, and held. */
function allDayOp(ctx, p) {
  const util = u();
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const ref = util.str(p, 'station', '');
  const station = ref !== '' ? K().stationRef(ctx.app, outlet.id, ref).id : '';
  return Object.assign({ outlet: outlet.id, station: station }, allDay(ctx.app, outlet.id, station));
}

/** kitchen.recent: the last 10 bumped tickets of a station (or of every station), or the expo's last 10 orders. */
function recentOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const names = stationNames(app, outlet.id);
  if (util.oneOf(p, 'view', ['station', 'expo'], 'station') === 'expo') {
    const rows = util.rows(
      app,
      "SELECT o.[[check]] AS chk, o.status AS status, o.round AS round, o.ready_at AS ready_at, o.collected_at AS collected_at FROM kitchen_orders o WHERE o.outlet = {:o} AND o.status != 'preparing' AND o.day = {:d} ORDER BY o.ready_at DESC LIMIT " + RECENT,
      { chk: '', status: '', round: 0, ready_at: '', collected_at: '' },
      { o: outlet.id, d: L('lib_outlets').today(app, outlet.id) },
    );
    const orders = [];
    for (const o of rows) {
      const ts = ticketViews(app, util.rows(app, 'SELECT ' + TICKET_COLS + ' FROM kitchen_tickets kt WHERE kt.[[check]] = {:c} AND kt.round = {:r} ORDER BY kt.fired_at', TICKET_SHAPE, { c: o.chk, r: o.round }), names);
      if (ts.length === 0) continue;
      orders.push({ check: ts[0].check, number: ts[0].number, table_label: ts[0].table_label, name: ts[0].name, mode: ts[0].mode, status: o.status, ready_at: K().iso(o.ready_at), collected_at: K().iso(o.collected_at), tickets: ts });
    }
    return { view: 'expo', orders: orders };
  }
  const ref = util.str(p, 'station', '');
  const station = ref !== '' ? K().stationRef(app, outlet.id, ref).id : '';
  const bind = { o: outlet.id };
  let where = "kt.outlet = {:o} AND kt.status = 'done'";
  if (station !== '') {
    where += ' AND kt.station = {:s}';
    bind.s = station;
  }
  const rows = util.rows(app, 'SELECT ' + TICKET_COLS + ' FROM kitchen_tickets kt WHERE ' + where + ' ORDER BY kt.done_at DESC LIMIT ' + RECENT, TICKET_SHAPE, bind);
  return { view: 'station', station: station, tickets: ticketViews(app, rows, names) };
}

/** kitchen.ticket: one ticket with what a printed chit needs. */
function ticketOp(ctx, p) {
  const app = ctx.app;
  const t = K().ticketRef(ctx, u().req(p, 'ticket'));
  const outlet = app.findRecordById('outlets', t.getString('outlet'));
  const names = stationNames(app, outlet.id);
  const view = ticketViews(app, u().rows(app, 'SELECT ' + TICKET_COLS + ' FROM kitchen_tickets kt WHERE kt.id = {:id}', TICKET_SHAPE, { id: t.id }), names)[0];
  const m = meta(app, outlet);
  return { ticket: view, outlet: m.outlet, allergens: m.allergens, courses: m.courses, thresholds: m.thresholds, show_dish_allergens: m.settings.show_dish_allergens, now: m.now };
}

/** kitchen.check: one check in the kitchen (is it ready, per station) with its tickets. */
function checkOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const check = util.req(p, 'check');
  const rec = util.byId(app, 'checks', check);
  if (rec === null) throw util.fail(404, 'No check ' + check + '. Run checks.list to see the open checks.', 'not_found', { param: 'check' });
  L('lib_outlets').mustSee(ctx, rec.getString('outlet'));
  const names = stationNames(app, rec.getString('outlet'));
  const r = K().readyOf(app, rec.id);
  const o = K().orderOf(app, rec.id);
  return {
    check: rec.id,
    number: rec.getInt('number'),
    ready: r.ready,
    stations: r.stations.map((s) => Object.assign({ name: names[s.station] || '' }, s)),
    order: o === null ? null : { status: o.getString('status'), round: o.getInt('round'), ready_at: K().iso(o.getString('ready_at')), served_at: K().iso(o.getString('served_at')), collected_at: K().iso(o.getString('collected_at')) },
    tickets: ticketViews(app, util.rows(app, 'SELECT ' + TICKET_COLS + ' FROM kitchen_tickets kt WHERE kt.[[check]] = {:c} ORDER BY kt.fired_at, kt.created', TICKET_SHAPE, { c: rec.id }), names),
  };
}

/** The station a kitchen screen shows: its own choice (prefs.layout), else the one set in Settings. */
function screenStation(d) {
  const layout = parse(d.prefs, {}).layout;
  const own = typeof layout === 'string' && layout.charAt(0) === '{' ? parse(layout, {}).st : '';
  return typeof own === 'string' && own !== '' ? own : d.station;
}

/** kitchen.overview: every station at a glance (open tickets, oldest, late, today's average, screens). */
function overviewOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const k = K();
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const m = meta(app, outlet);
  const now = Date.now();
  const amberMs = m.thresholds.amber_min * 60000;
  const redMs = m.thresholds.red_min * 60000;
  const by = {};
  const get = (id) => {
    if (by[id] === undefined) by[id] = { open: 0, rush: 0, amber: 0, late: 0, oldest_fired_at: '', items_open: 0, done_today: 0, avg_secs: 0, screens: 0, screens_online: 0 };
    return by[id];
  };
  for (const r of util.rows(app, "SELECT station, fired_at, rush FROM kitchen_tickets WHERE outlet = {:o} AND status = 'open'", { station: '', fired_at: '', rush: false }, { o: outlet.id })) {
    const s = get(r.station);
    const age = now - k.msOf(r.fired_at);
    s.open++;
    if (r.rush) s.rush++;
    if (age >= redMs) s.late++;
    else if (age >= amberMs) s.amber++;
    const f = k.iso(r.fired_at);
    if (s.oldest_fired_at === '' || f < s.oldest_fired_at) s.oldest_fired_at = f;
  }
  for (const r of util.rows(app, "SELECT kt.station AS station, CAST(COALESCE(SUM(ki.qty), 0) AS INTEGER) AS n FROM kitchen_items ki JOIN kitchen_tickets kt ON kt.id = ki.ticket WHERE kt.outlet = {:o} AND kt.status = 'open' AND ki.state = 'open' GROUP BY kt.station", { station: '', n: 0 }, { o: outlet.id })) get(r.station).items_open = r.n;
  for (const r of util.rows(app, "SELECT station, COUNT(*) AS n, CAST(COALESCE(AVG(secs), 0) AS INTEGER) AS avg FROM kitchen_tickets WHERE outlet = {:o} AND status = 'done' AND day = {:d} GROUP BY station", { station: '', n: 0, avg: 0 }, { o: outlet.id, d: L('lib_outlets').today(app, outlet.id) })) {
    const s = get(r.station);
    s.done_today = r.n;
    s.avg_secs = r.avg;
  }
  const screens = { expo: { screens: 0, online: 0 }, board: { screens: 0, online: 0 } };
  for (const d of util.rows(app, "SELECT kind, station, prefs, last_seen FROM devices WHERE outlet = {:o} AND status = 'paired' AND kind IN ('kitchen', 'expo', 'board')", { kind: '', station: '', prefs: '', last_seen: '' }, { o: outlet.id })) {
    const online = now - k.msOf(d.last_seen) < 2 * 60000;
    if (d.kind === 'kitchen') {
      const s = get(screenStation(d));
      s.screens++;
      if (online) s.screens_online++;
    } else {
      screens[d.kind].screens++;
      if (online) screens[d.kind].online++;
    }
  }
  const total = today(app, outlet.id, '');
  const orders = util.one(
    app,
    "SELECT CAST(COALESCE(SUM(CASE WHEN status = 'preparing' THEN 1 ELSE 0 END), 0) AS INTEGER) AS preparing, CAST(COALESCE(SUM(CASE WHEN status = 'ready' AND ready_at > {:since} THEN 1 ELSE 0 END), 0) AS INTEGER) AS ready FROM kitchen_orders WHERE outlet = {:o}",
    { preparing: 0, ready: 0 },
    { o: outlet.id, since: k.pb(now - k.settingsOf(app, outlet.id).board_dwell_min * 60000) },
  );
  return Object.assign(m, {
    view: 'overview',
    stations: m.stations.map((s) => Object.assign({}, s, get(s.id))),
    unrouted: by[''] !== undefined ? by[''] : null,
    expo: screens.expo,
    board: Object.assign({ preparing: orders !== null ? orders.preparing || 0 : 0, ready: orders !== null ? orders.ready || 0 : 0 }, screens.board),
    totals: { open: Object.keys(by).reduce((n, id) => n + by[id].open, 0), late: Object.keys(by).reduce((n, id) => n + by[id].late, 0), done_today: total.done_today, avg_secs: total.avg_secs },
  });
}

/** kitchen.times: ticket times by station over trading days (default today, at most 92 days). */
function timesOp(ctx, p) {
  const util = u();
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const d = L('lib_outlets').today(ctx.app, outlet.id);
  const from = util.day(p, 'from', d);
  const to = util.day(p, 'to', from > d ? from : d);
  if (to < from) throw util.fail(400, 'to is on or after from.', 'invalid_param', { param: 'to' });
  if (util.daysBetween(from, to) > 92) throw util.fail(400, 'At most 92 days at a time.', 'invalid_param', { param: 'to' });
  return K().times(ctx.app, outlet.id, from, to);
}

/** kitchen.settings: the outlet's kitchen settings with its stations and ticket colours. */
function settingsOp(ctx, p) {
  const app = ctx.app;
  const k = K();
  const outlet = L('lib_outlets').outletOf(ctx, p);
  return { outlet: outlet.id, settings: k.settingsOf(app, outlet.id), thresholds: k.thresholdsOf(app, outlet.id), stations: k.stationsOf(app, outlet.id), modes: k.MODES };
}

/** board.orders: the order board (numbers preparing, and ready for the dwell minutes, of the order types the outlet shows). */
function boardOrdersOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const k = K();
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const s = k.settingsOf(app, outlet.id);
  const now = Date.now();
  const rows = util.rows(
    app,
    "SELECT o.number AS number, o.mode AS mode, o.status AS status, o.fired_at AS fired_at, o.ready_at AS ready_at, c.status AS cstatus FROM kitchen_orders o JOIN checks c ON c.id = o.[[check]] WHERE o.outlet = {:o} AND c.status NOT IN ('void', 'merged') AND ((o.status = 'preparing' AND o.fired_at > {:prep}) OR (o.status = 'ready' AND o.ready_at > {:ready}))",
    { number: 0, mode: '', status: '', fired_at: '', ready_at: '', cstatus: '' },
    { o: outlet.id, prep: k.pb(now - BOARD_PREPARING_H * 3600000), ready: k.pb(now - s.board_dwell_min * 60000) },
  ).filter((r) => s.board_modes.indexOf(r.mode) >= 0);
  const preparing = rows.filter((r) => r.status === 'preparing').sort((a, b) => (a.fired_at < b.fired_at ? -1 : 1));
  const ready = rows.filter((r) => r.status === 'ready').sort((a, b) => (a.ready_at > b.ready_at ? -1 : 1));
  return {
    outlet: { id: outlet.id, name: outlet.getString('name') },
    preparing: preparing.map((r) => ({ number: r.number, mode: r.mode, since: k.iso(r.fired_at) })),
    ready: ready.map((r) => ({ number: r.number, mode: r.mode, since: k.iso(r.ready_at) })),
    dwell_min: s.board_dwell_min,
    modes: s.board_modes,
    now: new Date(now).toISOString(),
  };
}

module.exports = {
  ticketViews: ticketViews,
  stationNames: stationNames,
  allDay: allDay,
  boardOp: boardOp,
  allDayOp: allDayOp,
  recentOp: recentOp,
  ticketOp: ticketOp,
  checkOp: checkOp,
  overviewOp: overviewOp,
  timesOp: timesOp,
  settingsOp: settingsOp,
  boardOrdersOp: boardOrdersOp,
  screenStation: screenStation,
};
