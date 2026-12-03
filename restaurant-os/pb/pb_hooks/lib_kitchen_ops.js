/// <reference path="../pb_data/types.d.ts" />
/**
 * Kitchen actions (people and kitchen, expo and board screens; never your
 * AI agent): an item done, a ticket bumped, recalled, rushed, started now,
 * printed; an order ready at the pass, collected at the counter; the
 * outlet's kitchen settings.
 *
 * Every action runs in one transaction and is safe to repeat: a second bump
 * of a bumped ticket (two screens, a double tap) changes nothing.
 */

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

function tx(ctx, fn) {
  let out;
  ctx.app.runInTransaction((t) => {
    out = fn(L('lib_auth').withApp(ctx, t), t);
  });
  return out;
}

/** Words for the audit trail: "order 42 (T12)". */
function orderWords(t) {
  const label = t.getString('table_label') || t.getString('name');
  return 'order ' + t.getInt('number') + (label !== '' ? ' (' + label + ')' : '');
}

function stationName(app, id) {
  const r = u().one(app, 'SELECT name FROM stations WHERE id = {:id}', { name: '' }, { id: id || '' });
  return r !== null ? r.name : '';
}

/** One ticket as the screens read it. */
function ticketView(app, id) {
  const R = L('lib_kitchen_read');
  const t = app.findRecordById('kitchen_tickets', id);
  return R.ticketViews(app, u().rows(app, 'SELECT kt.id AS id, kt.[[check]] AS chk, kt.station AS station, kt.number AS number, kt.table_label AS table_label, kt.name AS name, kt.mode AS mode, kt.staff_name AS staff_name, kt.course AS course, kt.note AS note, kt.fire AS fire, kt.round AS round, kt.fired_at AS fired_at, kt.done_at AS done_at, kt.status AS status, kt.rush AS rush, kt.recalled_at AS recalled_at, kt.secs AS secs, kt.printed_at AS printed_at, kt.done_by AS done_by FROM kitchen_tickets kt WHERE kt.id = {:id}', { id: '', chk: '', station: '', number: 0, table_label: '', name: '', mode: '', staff_name: '', course: '', note: '', fire: '', round: 0, fired_at: '', done_at: '', status: '', rush: false, recalled_at: '', secs: 0, printed_at: '', done_by: '' }, { id: t.id }), R.stationNames(app, t.getString('outlet')))[0];
}

/* ---------------------------------------------------------------- items */

/** kitchen.done-item: tap an item done (or back to cooking with done false). A line done at every station goes ready. */
function doneItem(ctx, p) {
  const util = u();
  const done = util.bool(p, 'done', true);
  const ticketId = tx(ctx, (c) => {
    const app = c.app;
    const id = util.req(p, 'item');
    const it = util.byId(app, 'kitchen_items', id);
    if (it === null) throw util.fail(404, 'No kitchen item ' + id + '. Run kitchen.board to see the open tickets.', 'not_found', { param: 'item' });
    const t = K().ticketRef(c, it.getString('ticket'));
    if (it.getString('state') === 'void') throw util.fail(409, it.getString('name') + ' was voided.', 'item_void');
    const want = done ? 'done' : 'open';
    if (it.getString('state') === want) return t.id;
    const at = util.nowIso();
    it.set('state', want);
    it.set('done_at', done ? at : '');
    it.set('done_by_bump', false);
    app.save(it);
    if (done) K().linesAfter(c, [it.getString('line')], at, t.getString('station'));
    else K().unreadyLines(app, [it.getString('line')]);
    return t.id;
  });
  ctx.audited = true;
  return { ticket: ticketView(ctx.app, ticketId) };
}

/* --------------------------------------------------------------- tickets */

/** kitchen.bump: the whole ticket is done (every item); lines done everywhere go ready, the order may go ready. */
function bump(ctx, p) {
  const util = u();
  let words = '';
  let outlet = '';
  const out = tx(ctx, (c) => {
    const app = c.app;
    const t = K().ticketRef(c, util.req(p, 'ticket'));
    outlet = t.getString('outlet');
    if (t.getString('status') === 'done') return { id: t.id, already: true };
    const at = util.nowIso();
    const lines = K().closeTicket(app, t, at, c.name);
    const ready = K().linesAfter(c, lines, at, t.getString('station'));
    if (ready.length > 0 && K().settingsOf(app, outlet).serve_on_bump) K().serveLines(app, ready, at);
    K().syncOrder(c, t.getString('check'), at);
    words = 'Bumped ' + orderWords(t) + ' at ' + (stationName(app, t.getString('station')) || 'the kitchen');
    return { id: t.id, already: false };
  });
  if (out.already) ctx.audited = true;
  else L('lib_audit').note(ctx, { collection: 'kitchen_tickets', record: out.id, outlet: outlet, summary: words });
  return { ticket: ticketView(ctx.app, out.id), already: out.already };
}

/** The open tickets of a check's current round (a ticket names its check). */
function roundTickets(app, checkId, status) {
  const o = K().orderOf(app, checkId);
  const round = o !== null ? o.getInt('round') : 0;
  return u().findMany(app, 'kitchen_tickets', 'check = {:c} && round = {:r}' + (status ? ' && status = {:s}' : ''), 'fired_at', 0, { c: checkId, r: round, s: status || '' });
}

/** The check a call names: by check id, or through one of its tickets. */
function checkOfCall(ctx, p) {
  const util = u();
  const ticket = util.str(p, 'ticket', '');
  if (ticket !== '') return K().ticketRef(ctx, ticket).getString('check');
  const outlet = L('lib_outlets').outletOf(ctx, p);
  return K().orderRef(ctx, p, outlet.id).getString('check');
}

/** kitchen.recall: put a bumped ticket back on its screen (or every bumped ticket of a check's last round). */
function recall(ctx, p) {
  const util = u();
  let words = '';
  let outlet = '';
  const ids = tx(ctx, (c) => {
    const app = c.app;
    const ticket = util.str(p, 'ticket', '');
    let list;
    if (ticket !== '') list = [K().ticketRef(c, ticket)];
    else list = roundTickets(app, checkOfCall(c, p), 'done');
    list = list.filter((t) => t.getString('status') === 'done');
    if (list.length === 0) throw util.fail(409, 'Nothing to recall: the ticket is still on the screen.', 'not_bumped');
    const at = util.nowIso();
    const back = [];
    for (const t of list) {
      for (const it of util.findMany(app, 'kitchen_items', 'ticket = {:t} && state = "done" && done_by_bump = true', 'sort', 0, { t: t.id })) {
        it.set('state', 'open');
        it.set('done_at', '');
        it.set('done_by_bump', false);
        app.save(it);
        back.push(it.getString('line'));
      }
      t.set('status', 'open');
      t.set('done_at', '');
      t.set('recalled_at', at);
      t.set('done_by', '');
      app.save(t);
    }
    // The recalled food is cooking again on the register too.
    K().unreadyLines(app, back);
    const t0 = list[0];
    outlet = t0.getString('outlet');
    K().syncOrder(c, t0.getString('check'), at);
    words = 'Recalled ' + orderWords(t0) + (list.length === 1 ? ' at ' + (stationName(app, t0.getString('station')) || 'the kitchen') : '');
    return list.map((t) => t.id);
  });
  L('lib_audit').note(ctx, { collection: 'kitchen_tickets', record: ids[0], outlet: outlet, summary: words });
  return { tickets: ids.map((id) => ticketView(ctx.app, id)) };
}

/** kitchen.rush: flag an order rush (its open tickets jump to the front of every screen), or take the flag off. */
function rush(ctx, p) {
  const util = u();
  const on = util.bool(p, 'rush', true);
  let words = '';
  let outlet = '';
  const ids = tx(ctx, (c) => {
    const app = c.app;
    const check = checkOfCall(c, p);
    const list = roundTickets(app, check, 'open');
    if (list.length === 0) throw util.fail(409, 'That order has nothing cooking.', 'nothing_open');
    for (const t of list) {
      if (t.getBool('rush') === on) continue;
      t.set('rush', on);
      app.save(t);
    }
    outlet = list[0].getString('outlet');
    words = (on ? 'Rushed ' : 'Took the rush off ') + orderWords(list[0]);
    return list.map((t) => t.id);
  });
  L('lib_audit').note(ctx, { collection: 'kitchen_tickets', record: ids[0], outlet: outlet, summary: words });
  return { rush: on, tickets: ids.length };
}

/** kitchen.start-now: paced items of a ticket (or of an order) start now instead of at their time. */
function startNow(ctx, p) {
  const util = u();
  let outlet = '';
  let words = '';
  const n = tx(ctx, (c) => {
    const app = c.app;
    const ticket = util.str(p, 'ticket', '');
    const list = ticket !== '' ? [K().ticketRef(c, ticket)] : roundTickets(app, checkOfCall(c, p), 'open');
    if (list.length === 0) throw util.fail(409, 'That order has nothing cooking.', 'nothing_open');
    const now = util.nowIso();
    let count = 0;
    for (const t of list) {
      for (const it of util.findMany(app, 'kitchen_items', "ticket = {:t} && state = 'open' && paced_until > {:now}", 'sort', 0, { t: t.id, now: K().pb(Date.now()) })) {
        it.set('paced_until', '');
        app.save(it);
        count++;
      }
    }
    outlet = list[0].getString('outlet');
    words = 'Started ' + orderWords(list[0]) + ' now';
    return count;
  });
  if (n === 0) ctx.audited = true;
  else L('lib_audit').note(ctx, { outlet: outlet, summary: words });
  return { started: n };
}

/** kitchen.printed: a screen printed this ticket's chit (only the first screen to ask prints it). */
function printed(ctx, p) {
  const util = u();
  const first = tx(ctx, (c) => {
    const t = K().ticketRef(c, util.req(p, 'ticket'));
    if (t.getString('printed_at') !== '') return false;
    t.set('printed_at', util.nowIso());
    c.app.save(t);
    return true;
  });
  ctx.audited = true;
  return { print: first };
}

/* ---------------------------------------------------------------- orders */

/**
 * kitchen.ready: the expo's Ready. Every station's ticket of the order is
 * bumped, its lines go ready and then served, and the number moves to Ready
 * on the order board.
 */
function ready(ctx, p) {
  const util = u();
  let words = '';
  let outlet = '';
  const out = tx(ctx, (c) => {
    const app = c.app;
    const o = K().orderRef(c, p, L('lib_outlets').outletOf(c, p).id);
    const check = o.getString('check');
    outlet = o.getString('outlet');
    const at = util.nowIso();
    const lines = [];
    const open = roundTickets(app, check, 'open');
    for (const t of open) for (const l of K().closeTicket(app, t, at, c.name)) lines.push(l);
    K().linesAfter(c, lines, at, '');
    const all = [];
    for (const t of roundTickets(app, check, '')) for (const r of util.rows(app, 'SELECT line FROM kitchen_items WHERE ticket = {:t}', { line: '' }, { t: t.id })) all.push(r.line);
    const served = K().serveLines(app, all, at);
    const wasReady = o.getString('status') === 'ready';
    if (!wasReady || o.getString('ready_at') === '') o.set('ready_at', at);
    o.set('status', 'ready');
    o.set('ready_by', 'expo');
    o.set('served_at', at);
    o.set('collected_at', '');
    app.save(o);
    if (!wasReady) K().orderReady(c, check);
    words = 'Ready: order ' + o.getInt('number');
    return { order: o.id, bumped: open.length, served: served, number: o.getInt('number') };
  });
  L('lib_audit').note(ctx, { collection: 'kitchen_orders', record: out.order, outlet: outlet, summary: words });
  return out;
}

/** board.collect: the guest collected the order (it leaves the order board), or undo with collected false. */
function collect(ctx, p) {
  const util = u();
  const on = util.bool(p, 'collected', true);
  let words = '';
  let outlet = '';
  const out = tx(ctx, (c) => {
    const app = c.app;
    const o = K().orderRef(c, p, L('lib_outlets').outletOf(c, p).id);
    outlet = o.getString('outlet');
    if (on) {
      if (o.getString('status') === 'preparing') throw util.fail(409, 'Order ' + o.getInt('number') + ' is still cooking.', 'not_ready');
      o.set('status', 'collected');
      o.set('collected_at', util.nowIso());
    } else {
      if (o.getString('status') !== 'collected') return { order: o.id, number: o.getInt('number'), status: o.getString('status') };
      o.set('status', 'ready');
      o.set('collected_at', '');
      o.set('ready_at', util.nowIso());
    }
    app.save(o);
    words = (on ? 'Collected: order ' : 'Back on the board: order ') + o.getInt('number');
    return { order: o.id, number: o.getInt('number'), status: o.getString('status') };
  });
  L('lib_audit').note(ctx, { collection: 'kitchen_orders', record: out.order, outlet: outlet, summary: words });
  return out;
}

/* -------------------------------------------------------------- settings */

/** kitchen.settings-save: when orders are ready, serving on bump, the order board (people with full kitchen rights). */
function settingsSave(ctx, p) {
  const util = u();
  const k = K();
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const before = k.settingsOf(ctx.app, outlet.id);
  const readyBy = util.oneOf(p, 'ready_by', ['stations', 'expo'], undefined);
  const serve = util.bool(p, 'serve_on_bump', undefined);
  const dwell = util.num(p, 'board_dwell_min', { whole: true, min: 1, max: 60 });
  const chime = util.bool(p, 'chime', undefined);
  const dishAllergens = util.bool(p, 'show_dish_allergens', undefined);
  let modes = util.list(p, 'board_modes');
  if (modes !== undefined) {
    for (const m of modes) if (k.MODES.indexOf(m) < 0) throw util.fail(400, 'board_modes takes ' + k.MODES.join(', ') + '.', 'invalid_param', { param: 'board_modes' });
    modes = k.MODES.filter((m) => modes.indexOf(m) >= 0);
  }
  tx(ctx, (c) => {
    const app = c.app;
    let r = util.findOne(app, 'kitchen_settings', 'outlet = {:o}', { o: outlet.id });
    if (r === null) {
      r = util.newRecord(app, 'kitchen_settings');
      r.set('outlet', outlet.id);
      r.set('ready_by', before.ready_by);
      r.set('serve_on_bump', before.serve_on_bump);
      r.set('board_dwell_min', before.board_dwell_min);
      r.set('board_modes', before.board_modes);
      r.set('chime', before.chime);
      r.set('show_dish_allergens', before.show_dish_allergens);
    }
    if (readyBy !== undefined) r.set('ready_by', readyBy);
    if (serve !== undefined) r.set('serve_on_bump', serve);
    if (dwell !== null) r.set('board_dwell_min', dwell);
    if (modes !== undefined) r.set('board_modes', modes);
    if (chime !== undefined) r.set('chime', chime);
    if (dishAllergens !== undefined) r.set('show_dish_allergens', dishAllergens);
    app.save(r);
  });
  const after = k.settingsOf(ctx.app, outlet.id);
  L('lib_audit').note(ctx, { collection: 'kitchen_settings', record: outlet.id, outlet: outlet.id, summary: 'Changed the kitchen settings of ' + outlet.getString('name'), before: before, after: after });
  return { outlet: outlet.id, settings: after };
}

module.exports = {
  doneItem: doneItem,
  bump: bump,
  recall: recall,
  rush: rush,
  startNow: startNow,
  printed: printed,
  ready: ready,
  collect: collect,
  settingsSave: settingsSave,
};
