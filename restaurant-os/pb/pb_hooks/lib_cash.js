/// <reference path="../pb_data/types.d.ts" />
/**
 * Register shifts and the cash drawer (BUILD_SPEC 2.2, POS lib_shifts).
 *
 * A shift belongs to one register device (or, in the back office, to the
 * member selling from a browser). It opens with a float counted by
 * denomination of the outlet's currency, takes every payment made there
 * while it is open, and records cash moves: in, out, drops to the safe and
 * no-sale drawer opens (a manager approves cash moves and no sales unless
 * the person's role allows them). The X report reads the shift so far; the
 * close is blind by default (the count is entered without seeing what is
 * expected), then the expected cash, the difference and a Z number (gapless
 * per outlet) are kept with the shift. A difference writes an exception.
 *
 * Expected cash = float + cash payments taken (with cash tips) + cash in -
 * cash out - drops - cash refunds given from this drawer.
 */

// Notes and coins in use per currency, in minor units, largest first.
const DENOMINATIONS = {
  AED: [100000, 50000, 20000, 10000, 5000, 2000, 1000, 500, 100, 50, 25],
  AUD: [10000, 5000, 2000, 1000, 500, 200, 100, 50, 20, 10, 5],
  BRL: [20000, 10000, 5000, 2000, 1000, 500, 200, 100, 50, 25, 10, 5],
  CAD: [10000, 5000, 2000, 1000, 500, 200, 100, 25, 10, 5],
  CNY: [10000, 5000, 2000, 1000, 500, 100, 50, 10],
  EUR: [20000, 10000, 5000, 2000, 1000, 500, 200, 100, 50, 20, 10, 5, 2, 1],
  GBP: [5000, 2000, 1000, 500, 200, 100, 50, 20, 10, 5, 2, 1],
  HKD: [100000, 50000, 10000, 5000, 2000, 1000, 500, 200, 100, 50, 20, 10],
  IDR: [10000000, 5000000, 2000000, 1000000, 500000, 200000, 100000, 50000, 20000, 10000],
  INR: [50000, 20000, 10000, 5000, 2000, 1000, 500, 200, 100],
  JPY: [10000, 5000, 1000, 500, 100, 50, 10, 5, 1],
  KES: [100000, 50000, 20000, 10000, 5000, 2000, 1000, 500, 100],
  KRW: [50000, 10000, 5000, 1000, 500, 100, 50, 10],
  MXN: [100000, 50000, 20000, 10000, 5000, 2000, 1000, 500, 200, 100, 50],
  MYR: [10000, 5000, 2000, 1000, 500, 100, 50, 20, 10, 5],
  NGN: [100000, 50000, 20000, 10000, 5000, 2000, 1000, 500],
  NZD: [10000, 5000, 2000, 1000, 500, 200, 100, 50, 20, 10],
  PHP: [100000, 50000, 20000, 10000, 5000, 2000, 1000, 500, 100, 25],
  SAR: [50000, 20000, 10000, 5000, 1000, 500, 200, 100, 50, 25],
  SGD: [10000, 5000, 1000, 500, 200, 100, 50, 20, 10, 5],
  THB: [100000, 50000, 10000, 5000, 2000, 1000, 500, 200, 100, 50, 25],
  TWD: [100000, 50000, 10000, 5000, 1000, 500, 100],
  USD: [10000, 5000, 2000, 1000, 500, 100, 25, 10, 5, 1],
  VND: [500000, 200000, 100000, 50000, 20000, 10000, 5000, 2000, 1000],
  ZAR: [20000, 10000, 5000, 2000, 1000, 500, 200, 100, 50, 20, 10],
};
// The smallest note per currency (everything below it is a coin).
const SMALLEST_NOTE = { AED: 500, AUD: 500, BRL: 200, CAD: 500, CNY: 100, EUR: 500, GBP: 500, HKD: 1000, IDR: 100000, INR: 1000, JPY: 1000, KES: 5000, KRW: 1000, MXN: 2000, MYR: 100, NGN: 500, NZD: 500, PHP: 2000, SAR: 500, SGD: 200, THB: 2000, TWD: 10000, USD: 100, VND: 1000, ZAR: 1000 };

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}

/** The notes and coins of a currency: [{ value_minor, kind }] (empty: count the amount instead). */
function denominations(currency) {
  const list = DENOMINATIONS[String(currency || '').toUpperCase()] || [];
  const note = SMALLEST_NOTE[String(currency || '').toUpperCase()] || 0;
  return list.map((v) => ({ value_minor: v, kind: v >= note ? 'note' : 'coin' }));
}

/** A count by denomination { "<value_minor>": count } and its total; or a plain amount for a currency without a list. */
function readCount(p, name, amountName, currency) {
  const util = u();
  const list = denominations(currency);
  const raw = util.obj(p, name);
  if (raw !== undefined && Object.keys(raw).length > 0) {
    if (list.length === 0) throw util.fail(400, currency + ' has no denomination list here: give ' + amountName + ' instead.', 'invalid_param', { param: name });
    const out = {};
    let total = 0;
    for (const k of Object.keys(raw)) {
      const v = Number(k);
      if (list.filter((d) => d.value_minor === v).length === 0) throw util.fail(400, name + ': ' + k + ' is not a note or coin of ' + currency + '.', 'invalid_param', { param: name });
      const n = Number(raw[k]);
      if (!Number.isInteger(n) || n < 0 || n > 100000) throw util.fail(400, name + ': the count of ' + k + ' is a whole number.', 'invalid_param', { param: name });
      if (n > 0) out[k] = n;
      total += v * n;
    }
    return { count: out, total: total };
  }
  const amt = util.num(p, amountName, { whole: true, min: 0 });
  if (amt === null) return null;
  return { count: {}, total: amt };
}

/** The open shift of the caller's drawer: this device's, or (back office) this member's. */
function shiftFor(c, outletId) {
  const util = u();
  if (c.isAgent) return null;
  if (c.deviceId) return util.findOne(c.app, 'cash_shifts', "device = {:d} && status = 'open'", { d: c.deviceId });
  if (c.memberId) return util.findOne(c.app, 'cash_shifts', "member = {:m} && device = '' && status = 'open'" + (outletId ? ' && outlet = {:o}' : ''), { m: c.memberId, o: outletId || '' });
  return null;
}

function sum(app, sql, bind) {
  const r = u().one(app, sql, { n: 0 }, bind);
  return r === null ? 0 : r.n;
}

/** What a shift holds so far: tenders taken, tips, refunds, moves and the cash expected. */
function report(app, shift) {
  const util = u();
  const id = shift.id;
  const tenders = util.rows(
    app,
    "SELECT tender, tender_name, kind, COUNT(*) AS n, CAST(COALESCE(SUM(amount_minor), 0) AS INTEGER) AS amount, CAST(COALESCE(SUM(tip_minor), 0) AS INTEGER) AS tips, CAST(COALESCE(SUM(rounding_minor), 0) AS INTEGER) AS rounding FROM payments WHERE shift = {:s} AND status = 'ok' GROUP BY tender, tender_name, kind ORDER BY amount DESC",
    { tender: '', tender_name: '', kind: '', n: 0, amount: 0, tips: 0, rounding: 0 },
    { s: id },
  );
  const refunds = util.rows(app, 'SELECT tender, tender_kind, COUNT(*) AS n, CAST(COALESCE(SUM(amount_minor), 0) AS INTEGER) AS amount FROM refunds WHERE shift = {:s} GROUP BY tender, tender_kind', { tender: '', tender_kind: '', n: 0, amount: 0 }, { s: id });
  const moves = util.findMany(app, 'cash_moves', 'shift = {:s}', 'at', 0, { s: id }).map(moveView);
  const mv = (k) => moves.filter((m) => m.kind === k).reduce((s, m) => s + m.amount_minor, 0);
  const cashIn = tenders.filter((t) => t.kind === 'cash').reduce((s, t) => s + t.amount + t.tips, 0);
  const cashRefunds = refunds.filter((r) => r.tender_kind === 'cash').reduce((s, r) => s + r.amount, 0);
  const float = shift.getInt('float_minor');
  const expected = float + cashIn + mv('in') - mv('out') - mv('drop') - cashRefunds;
  const checks = sum(app, "SELECT COUNT(DISTINCT `check`) AS n FROM payments WHERE shift = {:s} AND status = 'ok'", { s: id });
  return {
    float_minor: float,
    tenders: tenders.map((t) => ({ tender: t.tender, name: t.tender_name, kind: t.kind, count: t.n, amount_minor: t.amount, tips_minor: t.tips, rounding_minor: t.rounding })),
    taken_minor: tenders.reduce((s, t) => s + t.amount, 0),
    tips_minor: tenders.reduce((s, t) => s + t.tips, 0),
    checks: checks,
    refunds: refunds.map((r) => ({ tender: r.tender, kind: r.tender_kind, count: r.n, amount_minor: r.amount })),
    refunds_minor: refunds.reduce((s, r) => s + r.amount, 0),
    moves: moves,
    cash: { float_minor: float, sales_minor: cashIn, in_minor: mv('in'), out_minor: mv('out'), drops_minor: mv('drop'), refunds_minor: cashRefunds, no_sales: moves.filter((m) => m.kind === 'no_sale').length, expected_minor: expected },
    expected_minor: expected,
  };
}

function moveView(m) {
  return { id: m.id, kind: m.getString('kind'), amount_minor: m.getInt('amount_minor'), reason: m.getString('reason'), note: m.getString('note'), by_name: m.getString('by_name'), approver: m.getString('approver'), at: m.getString('at') };
}

/** A shift as screens show it; the expected cash only when `full` (managers, or after a close that is not blind). */
function view(app, s, full) {
  const util = u();
  const dev = s.getString('device') !== '' ? util.byId(app, 'devices', s.getString('device')) : null;
  const out = {
    id: s.id,
    outlet: s.getString('outlet'),
    device: s.getString('device'),
    device_name: dev ? dev.getString('name') : '',
    member: s.getString('member'),
    opened_by: s.getString('opened_by'),
    opened_by_name: s.getString('opened_by_name'),
    opened_at: s.getString('opened_at'),
    day: s.getString('day'),
    float: util.jsonOf(s, 'float', {}) || {},
    float_minor: s.getInt('float_minor'),
    status: s.getString('status'),
    blind: s.getBool('blind'),
    closed_at: s.getString('closed_at'),
    closed_by_name: s.getString('closed_by_name'),
    z_number: s.getInt('z_number'),
    note: s.getString('note'),
  };
  if (full) {
    out.counted = util.jsonOf(s, 'counted', {}) || {};
    out.counted_minor = s.getInt('counted_minor');
    out.expected_minor = s.getInt('expected_minor');
    out.diff_minor = s.getInt('diff_minor');
    out.report = s.getString('status') === 'closed' ? util.jsonOf(s, 'summary', null) : report(app, s);
  }
  return out;
}

/** The X report without what the drawer's cash comes to (blind close): no cash tenders, cash tips or refunds, no expected cash. */
function blindReport(v) {
  const r = v.report;
  v.blind_report = true;
  delete v.expected_minor;
  delete v.counted_minor;
  delete v.diff_minor;
  delete v.counted;
  if (!r) return v;
  r.tenders = r.tenders.filter((t) => t.kind !== 'cash');
  r.refunds = r.refunds.filter((x) => x.kind !== 'cash');
  r.taken_minor = r.tenders.reduce((a, t) => a + t.amount_minor, 0);
  r.tips_minor = r.tenders.reduce((a, t) => a + t.tips_minor, 0);
  r.refunds_minor = r.refunds.reduce((a, x) => a + x.amount_minor, 0);
  r.cash = null;
  r.expected_minor = null;
  return v;
}

/** May the caller see expected cash and differences (managers)? */
function seesCash(ctx) {
  const auth = L('lib_auth');
  return ctx.isAgent || auth.can(ctx, 'money', 'view') || auth.can(ctx, 'register', 'full');
}

function shiftRef(ctx, id) {
  const util = u();
  const s = util.byId(ctx.app, 'cash_shifts', String(id || ''));
  if (s === null) throw util.fail(404, 'No shift ' + id + '. Run shifts.list.', 'not_found', { param: 'shift' });
  L('lib_outlets').mustSee(ctx, s.getString('outlet'));
  return s;
}

/** The caller's shift: the one named, or the open one of this drawer. */
function mine(ctx, p, needOpen) {
  const util = u();
  const id = util.str(p, 'shift', '');
  if (id !== '') return shiftRef(ctx, id);
  const s = shiftFor(ctx, '');
  if (s === null && needOpen) throw util.fail(409, 'No register shift is open here. Open one with its float first.', 'no_shift');
  return s;
}

/* ------------------------------------------------------------------ ops */

/** shifts.current: the open shift of this drawer (or none), the notes and coins to count, blind or not. */
function currentOp(ctx, p) {
  const util = u();
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const s = shiftFor(ctx, outlet.id);
  const settings = L('lib_days').settingsOf(ctx.app, outlet.id);
  // own_x: this person may read the X report of this drawer (shifts.x) without cash rights: their role's drawer_x.
  return { shift: s ? view(ctx.app, s, seesCash(ctx) || !settings.blind_close) : null, currency: outlet.getString('currency'), denominations: denominations(outlet.getString('currency')), blind: settings.blind_close, sees_cash: seesCash(ctx), own_x: !ctx.isAgent && ctx.limits !== undefined && ctx.limits !== null && ctx.limits.drawer_x === true, last: lastClosed(ctx, outlet.id) };
}

function lastClosed(ctx, outletId) {
  const util = u();
  let rows = [];
  if (ctx.deviceId) rows = util.findMany(ctx.app, 'cash_shifts', "device = {:d} && status = 'closed'", '-closed_at', 1, { d: ctx.deviceId });
  else if (ctx.memberId) rows = util.findMany(ctx.app, 'cash_shifts', "member = {:m} && status = 'closed' && outlet = {:o}", '-closed_at', 1, { m: ctx.memberId, o: outletId });
  return rows.length > 0 ? view(ctx.app, rows[0], seesCash(ctx)) : null;
}

/** shifts.open: open this drawer with its float (by denomination, or float_minor for a currency without a list). */
function openOp(ctx, p) {
  const util = u();
  if (ctx.isAgent) throw util.fail(403, 'People open registers.', 'agent_not_permitted');
  const outlet = L('lib_outlets').outletOf(ctx, p);
  if (!ctx.deviceId && !ctx.memberId) throw util.fail(403, 'Open a register from a register or from your own account.', 'not_permitted');
  const settings = L('lib_days').settingsOf(ctx.app, outlet.id);
  const cnt = readCount(p, 'float', 'float_minor', outlet.getString('currency')) || { count: {}, total: 0 };
  let id = '';
  L('lib_checks_ops').tx(ctx, (c) => {
    if (shiftFor(c, outlet.id) !== null) throw util.fail(409, 'A shift is open on this register already.', 'shift_open');
    const s = util.newRecord(c.app, 'cash_shifts');
    s.set('outlet', outlet.id);
    s.set('device', c.deviceId || '');
    s.set('member', c.deviceId ? '' : c.memberId || '');
    s.set('opened_by', c.staffId || '');
    s.set('opened_by_name', util.clip(c.name || '', 120));
    s.set('opened_at', util.nowIso());
    s.set('day', L('lib_days').current(c.app, outlet.id).getString('day'));
    s.set('float', cnt.count);
    s.set('float_minor', cnt.total);
    s.set('status', 'open');
    s.set('blind', settings.blind_close);
    s.set('note', util.text(p, 'note', 500, ''));
    c.app.save(s);
    id = s.id;
  });
  const s = ctx.app.findRecordById('cash_shifts', id);
  L('lib_audit').note(ctx, { collection: 'cash_shifts', record: id, outlet: outlet.id, summary: 'Opened a register shift with a float of ' + L('lib_money').format(cnt.total, outlet.getString('currency')) });
  return view(ctx.app, s, true);
}

/** shifts.move: cash in, out or a drop to the safe (approval cash_move unless the role handles cash). */
function moveOp(ctx, p) {
  const util = u();
  const kind = util.oneOf(p, 'kind', ['in', 'out', 'drop'], '');
  if (kind === '') throw util.fail(400, 'kind is in, out or drop.', 'missing_param', { param: 'kind' });
  let words = '';
  const out = L('lib_checks_ops').tx(ctx, (c) => {
    const s = mine(c, p, true);
    if (s.getString('status') !== 'open') throw util.fail(409, 'That shift is closed.', 'shift_closed');
    const outlet = c.app.findRecordById('outlets', s.getString('outlet'));
    let amount = util.num(p, 'amount_minor', { whole: true, min: 1 });
    if (amount === null) amount = util.money(p, 'amount', outlet.getString('currency'), { positive: true });
    if (amount === null) throw util.fail(400, 'amount is the cash moved, e.g. 50.00.', 'missing_param', { param: 'amount' });
    const ap = c.ap.approval;
    if (kind !== 'in' && amount > report(c.app, s).expected_minor) throw util.fail(409, 'The drawer should hold less than that.', 'not_enough_cash');
    const m = util.newRecord(c.app, 'cash_moves');
    m.set('shift', s.id);
    m.set('outlet', s.getString('outlet'));
    m.set('kind', kind);
    m.set('amount_minor', amount);
    m.set('reason', util.clip(ap ? ap.reason.label : '', 160));
    m.set('note', util.text(p, 'note', 300, ''));
    m.set('staff', c.staffId || '');
    m.set('by_name', util.clip(c.name || '', 120));
    m.set('approver', ap ? util.clip(ap.approver.name, 120) : '');
    m.set('at', util.nowIso());
    c.app.save(m);
    words = (kind === 'in' ? 'Cash in ' : kind === 'out' ? 'Cash out ' : 'Safe drop ') + L('lib_money').format(amount, outlet.getString('currency'));
    return s.id;
  });
  const s = ctx.app.findRecordById('cash_shifts', out);
  L('lib_audit').note(ctx, { collection: 'cash_shifts', record: s.id, outlet: s.getString('outlet'), summary: words });
  return view(ctx.app, s, seesCash(ctx));
}

/** shifts.no-sale: open the drawer without a sale (approval no_sale unless the role may); always an exception. */
function noSaleOp(ctx, p) {
  const util = u();
  ctx.exceptions = [];
  const out = L('lib_checks_ops').tx(ctx, (c) => {
    const s = mine(c, p, true);
    if (s.getString('status') !== 'open') throw util.fail(409, 'That shift is closed.', 'shift_closed');
    const ap = c.ap.approval;
    const m = util.newRecord(c.app, 'cash_moves');
    m.set('shift', s.id);
    m.set('outlet', s.getString('outlet'));
    m.set('kind', 'no_sale');
    m.set('amount_minor', 0);
    m.set('reason', util.clip(ap ? ap.reason.label : '', 160));
    m.set('note', util.text(p, 'note', 300, ''));
    m.set('staff', c.staffId || '');
    m.set('by_name', util.clip(c.name || '', 120));
    m.set('approver', ap ? util.clip(ap.approver.name, 120) : '');
    m.set('at', util.nowIso());
    c.app.save(m);
    L('lib_days').exception(c, { kind: 'no_sale', outlet: s.getString('outlet'), shift: s.id, label: 'Drawer opened without a sale', amount_minor: 0, approver: ap ? ap.approver.name : '', reason: ap ? ap.reason.label : util.text(p, 'note', 300, '') });
    return s.id;
  });
  L('lib_days').afterExceptions(ctx.app, ctx.exceptions);
  const s = ctx.app.findRecordById('cash_shifts', out);
  L('lib_audit').note(ctx, { collection: 'cash_shifts', record: s.id, outlet: s.getString('outlet'), summary: 'Opened the drawer without a sale' });
  return { opened: true, shift: view(ctx.app, s, seesCash(ctx)) };
}

/** shifts.x: the X report of a shift so far (managers). */
function xOp(ctx, p) {
  const util = u();
  const cash = seesCash(ctx);
  // Without cash rights only a role with drawer_x (the cashier) reads an X report, and only of the drawer it runs:
  // the open shift of this register. Others are refused as the permission check words it.
  if (!cash && !(ctx.limits && ctx.limits.drawer_x === true)) {
    const auth = L('lib_auth');
    throw auth.refusal(ctx, 'do this', auth.accessWords('money', 'view') + ' or ' + auth.accessWords('register', 'full'), { module: 'money', level: 'view' });
  }
  const s = mine(ctx, p, true);
  const outlet = ctx.app.findRecordById('outlets', s.getString('outlet'));
  if (!cash) {
    const own = shiftFor(ctx, '');
    if (own === null || own.id !== s.id) throw util.fail(403, 'You can read the X report of your own open drawer only.', 'not_permitted', { param: 'shift' });
  }
  const v = view(ctx.app, s, true);
  // A blind close keeps the cash in the drawer unknown to the person who counts it.
  if (!cash && L('lib_days').settingsOf(ctx.app, outlet.id).blind_close) blindReport(v);
  v.currency = outlet.getString('currency');
  v.outlet_name = outlet.getString('name');
  v.printed_at = u().nowIso();
  return v;
}

/**
 * shifts.close: count the drawer (by denomination, or counted_minor) and
 * close the shift: expected, difference and a Z number are kept; a
 * difference is an exception. A blind close answers the difference only to
 * people who see cash (managers).
 */
function closeOp(ctx, p) {
  const util = u();
  ctx.exceptions = [];
  let words = '';
  const out = L('lib_checks_ops').tx(ctx, (c) => {
    const s = mine(c, p, true);
    if (s.getString('status') !== 'open') throw util.fail(409, 'That shift is closed already.', 'shift_closed');
    const outlet = c.app.findRecordById('outlets', s.getString('outlet'));
    const cnt = readCount(p, 'counted', 'counted_minor', outlet.getString('currency'));
    if (cnt === null) throw util.fail(400, 'Count the drawer: counted (by denomination) or counted_minor.', 'missing_param', { param: 'counted' });
    const rep = report(c.app, s);
    const diff = cnt.total - rep.expected_minor;
    const z = util.nextNumber(c.app, 'z:' + outlet.id);
    s.set('counted', cnt.count);
    s.set('counted_minor', cnt.total);
    s.set('expected_minor', rep.expected_minor);
    s.set('diff_minor', diff);
    s.set('status', 'closed');
    s.set('closed_at', util.nowIso());
    s.set('closed_by', c.staffId || '');
    s.set('closed_by_name', util.clip(c.name || '', 120));
    s.set('z_number', z);
    const n = util.text(p, 'note', 500, '');
    if (n !== '') s.set('note', n);
    rep.counted_minor = cnt.total;
    rep.diff_minor = diff;
    s.set('summary', rep);
    c.app.save(s);
    if (diff !== 0) L('lib_days').exception(c, { kind: 'cash_diff', outlet: outlet.id, shift: s.id, label: 'Drawer ' + (diff > 0 ? 'over' : 'short') + ' at shift report ' + z, amount_minor: Math.abs(diff), reason: n });
    L('lib_events').emit(c, 'register.closed', { shift: view(c.app, s, true) });
    words = 'Closed the register shift (shift report ' + z + ')';
    return s.id;
  });
  L('lib_days').afterExceptions(ctx.app, ctx.exceptions);
  const s = ctx.app.findRecordById('cash_shifts', out);
  L('lib_audit').note(ctx, { collection: 'cash_shifts', record: s.id, outlet: s.getString('outlet'), summary: words });
  const settings = L('lib_days').settingsOf(ctx.app, s.getString('outlet'));
  return view(ctx.app, s, seesCash(ctx) || !settings.blind_close);
}

/** shifts.list: the shifts of an outlet (a day, or open ones), newest first, with Z numbers and differences. */
function listOp(ctx, p) {
  const util = u();
  const outlet = L('lib_outlets').pick(ctx, util.str(p, 'outlet', ''));
  if (outlet === null) return { shifts: [], total: 0 };
  const where = ['outlet = {:o}'];
  const bind = { o: outlet.id };
  const status = util.oneOf(p, 'status', ['open', 'closed', 'all'], 'all');
  if (status !== 'all') {
    where.push('status = {:s}');
    bind.s = status;
  }
  const day = util.day(p, 'day', '');
  if (day !== '') {
    where.push("(day = {:d} || (closed_at != '' && closed_at >= {:from} && closed_at < {:to}))");
    bind.d = day;
    const zone = util.zoneOf(ctx.app, outlet.id);
    bind.from = new Date(util.utcOf(zone, day, '00:00')).toISOString().replace('T', ' ');
    bind.to = new Date(util.utcOf(zone, util.dayAdd(day, 1), '00:00')).toISOString().replace('T', ' ');
  }
  const pg = util.page(p, 50, 500);
  const rows = util.findMany(ctx.app, 'cash_shifts', where.join(' && '), '-opened_at', pg.limit + pg.offset, bind).slice(pg.offset);
  const full = seesCash(ctx);
  return { shifts: rows.map((s) => view(ctx.app, s, full)), total: rows.length + pg.offset, currency: outlet.getString('currency') };
}

/** shifts.get: one shift with its moves and report. */
function getOp(ctx, p) {
  const s = shiftRef(ctx, u().req(p, 'shift'));
  const v = view(ctx.app, s, seesCash(ctx));
  const outlet = ctx.app.findRecordById('outlets', s.getString('outlet'));
  v.currency = outlet.getString('currency');
  v.outlet_name = outlet.getString('name');
  v.denominations = denominations(outlet.getString('currency'));
  return v;
}

module.exports = {
  DENOMINATIONS: DENOMINATIONS,
  denominations: denominations,
  shiftFor: shiftFor,
  report: report,
  view: view,
  currentOp: currentOp,
  openOp: openOp,
  moveOp: moveOp,
  noSaleOp: noSaleOp,
  xOp: xOp,
  closeOp: closeOp,
  listOp: listOp,
  getOp: getOp,
};
