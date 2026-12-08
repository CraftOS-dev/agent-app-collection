/// <reference path="../pb_data/types.d.ts" />
/**
 * Trading days, exceptions and the register's settings per outlet.
 *
 * A trading day belongs to an outlet and honours its cutoff (before 04:00 by
 * default it is still the day before: lib_outlets.today). current() is the
 * day sales and checks land on: today's, or the next one when today's was
 * closed early. A day closes once every register shift of the outlet is
 * closed and no check of that day (or before) is open; otherwise the close
 * answers what blocks it. Closing keeps the day's figures, emits
 * day.closed { outlet, day, record } and, when the owner switched it on,
 * asks your AI agent for a briefing (briefing_requested, once per day).
 *
 * Exceptions are rows for voids, comps, discounts, refunds, no sales, cash
 * differences and reopens, with who, the approver and why. One at or over
 * the outlet's threshold is `over`; with the owner's switch on, your AI
 * agent is asked to explain it (exception_review, once per exception).
 */

const DEFAULTS = { exception_minor: 0, agent_auto_fire: false, pace: true, blind_close: true, after_pay: 'ask' };
const KINDS = ['void', 'comp', 'discount', 'refund', 'no_sale', 'cash_diff', 'reopen'];
// Every kind exceptions.list filters by: the register's own and the team's (plain code writes those: missed clock-outs, overtime heading past the rules).
const LIST_KINDS = KINDS.concat(['missed_clock_out', 'overtime_risk']);

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}

/* ------------------------------------------------------------ settings */

/** The register's settings of an outlet (defaults until someone saves them). */
function settingsOf(app, outletId) {
  const r = u().findOne(app, 'register_settings', 'outlet = {:o}', { o: outletId || '' });
  if (r === null) return Object.assign({ outlet: outletId || '' }, DEFAULTS);
  return {
    outlet: outletId,
    exception_minor: r.getInt('exception_minor'),
    agent_auto_fire: r.getBool('agent_auto_fire'),
    pace: r.getBool('pace'),
    blind_close: r.getBool('blind_close'),
    after_pay: r.getString('after_pay') || 'ask',
  };
}

/** register.settings-save: the outlet's register settings (people with full register rights). */
function settingsSave(ctx, p) {
  const util = u();
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const before = settingsOf(ctx.app, outlet.id);
  let r = util.findOne(ctx.app, 'register_settings', 'outlet = {:o}', { o: outlet.id });
  if (r === null) {
    r = util.newRecord(ctx.app, 'register_settings');
    r.set('outlet', outlet.id);
    for (const k of Object.keys(DEFAULTS)) r.set(k, DEFAULTS[k]);
  }
  const ex = util.num(p, 'exception_minor', { whole: true, min: 0 });
  if (ex !== null) r.set('exception_minor', ex);
  for (const k of ['agent_auto_fire', 'pace', 'blind_close']) {
    const v = util.bool(p, k, null);
    if (v !== null && v !== undefined) r.set(k, v);
  }
  const ap = util.oneOf(p, 'after_pay', ['ask', 'print', 'none'], '');
  if (ap !== '') r.set('after_pay', ap);
  ctx.app.save(r);
  const after = settingsOf(ctx.app, outlet.id);
  L('lib_audit').note(ctx, { collection: 'register_settings', record: r.id, outlet: outlet.id, summary: 'Changed the register settings of ' + outlet.getString('name'), before: before, after: after });
  return after;
}

/** register.settings: the outlet's register settings. */
function settingsGet(ctx, p) {
  const outlet = L('lib_outlets').outletOf(ctx, p);
  return settingsOf(ctx.app, outlet.id);
}

/* ---------------------------------------------------------------- days */

function dayRec(app, outletId, day) {
  return u().findOne(app, 'days', 'outlet = {:o} && day = {:d}', { o: outletId, d: day });
}

function makeDay(app, outletId, day) {
  const r = u().newRecord(app, 'days');
  r.set('outlet', outletId);
  r.set('day', day);
  r.set('status', 'open');
  r.set('opened_at', u().nowIso());
  r.set('summary', {});
  r.set('agent_asks', {});
  app.save(r);
  return r;
}

/** The trading day new checks and sales land on (made when missing): today's, or the next when today's is closed. */
function current(app, outletId) {
  const util = u();
  let day = L('lib_outlets').today(app, outletId);
  for (let i = 0; i < 7; i++) {
    const r = dayRec(app, outletId, day);
    if (r === null) return makeDay(app, outletId, day);
    if (r.getString('status') === 'open') return r;
    day = util.dayAdd(day, 1);
  }
  throw util.fail(409, 'The next seven trading days are closed already.', 'day_closed');
}

/** The current trading day without writing: { id, day, status, opened_at } (id '' when not made yet). */
function peek(app, outletId) {
  const util = u();
  let day = L('lib_outlets').today(app, outletId);
  for (let i = 0; i < 7; i++) {
    const r = dayRec(app, outletId, day);
    if (r === null) return { id: '', day: day, status: 'open', opened_at: '' };
    if (r.getString('status') === 'open') return { id: r.id, day: day, status: 'open', opened_at: r.getString('opened_at') };
    day = util.dayAdd(day, 1);
  }
  return { id: '', day: day, status: 'open', opened_at: '' };
}

/** What stops a day closing: open checks of that day or before, open register shifts. */
function blockers(app, outletId, day) {
  const util = u();
  const out = [];
  for (const c of util.findMany(app, 'checks', "outlet = {:o} && status = 'open' && day <= {:d}", 'opened_at', 0, { o: outletId, d: day })) {
    const t = util.jsonOf(c, 'totals', {}) || {};
    out.push({ kind: 'check', id: c.id, number: c.getInt('number'), label: c.getString('label'), table_label: c.getString('table_label'), name: c.getString('name'), staff_name: c.getString('staff_name'), total_minor: t.total_minor || 0, training: c.getBool('training') });
  }
  for (const s of util.findMany(app, 'cash_shifts', "outlet = {:o} && status = 'open'", 'opened_at', 0, { o: outletId })) {
    const d = s.getString('device') !== '' ? util.byId(app, 'devices', s.getString('device')) : null;
    out.push({ kind: 'shift', id: s.id, device_name: d ? d.getString('name') : '', opened_by_name: s.getString('opened_by_name'), opened_at: s.getString('opened_at') });
  }
  return out;
}

const I = (n) => 'CAST(COALESCE(' + n + ', 0) AS INTEGER)';

/**
 * The figures of a trading day (training never counts). Net is before tax
 * and tips, after discounts and comps, with the service charge, less refunds
 * before tax; the average check is net per check, as lib_reports.daySummary
 * (a sale reversed by a reopen is taken back by its reopen refund here, so
 * net may differ from the reports by that sale's cash rounding).
 */
function summarize(app, outletId, day) {
  const util = u();
  const s = util.one(
    app,
    'SELECT COUNT(*) AS n, ' + I('SUM(total_minor)') + ' AS total, ' + I('SUM(net_minor)') + ' AS net, ' + I('SUM(tax_minor)') + ' AS tax, ' + I('SUM(discount_minor)') + ' AS discounts, ' + I('SUM(comp_minor)') + ' AS comps, ' + I('SUM(service_minor)') + ' AS service, ' + I('SUM(tips_minor)') + ' AS tips, ' + I('SUM(rounding_minor)') + ' AS rounding, ' + I('SUM(covers)') + ' AS covers FROM sales WHERE outlet = {:o} AND day = {:d} AND training = 0',
    { n: 0, total: 0, net: 0, tax: 0, discounts: 0, comps: 0, service: 0, tips: 0, rounding: 0, covers: 0 },
    { o: outletId, d: day },
  );
  const rf = util.one(app, "SELECT COUNT(*) AS n, " + I('SUM(amount_minor)') + ' AS amount, ' + I('SUM(tax_minor)') + " AS tax, " + I("SUM(CASE WHEN kind = 'reopen' THEN 1 ELSE 0 END)") + ' AS reopened, ' + I("SUM(CASE WHEN kind = 'reopen' THEN amount_minor ELSE 0 END)") + ' AS reopened_minor FROM refunds WHERE outlet = {:o} AND day = {:d} AND training = 0', { n: 0, amount: 0, tax: 0, reopened: 0, reopened_minor: 0 }, { o: outletId, d: day });
  const modes = util.rows(app, 'SELECT mode, COUNT(*) AS n, ' + I('SUM(total_minor)') + ' AS total FROM sales WHERE outlet = {:o} AND day = {:d} AND training = 0 GROUP BY mode ORDER BY total DESC', { mode: '', n: 0, total: 0 }, { o: outletId, d: day });
  const tenders = util.rows(
    app,
    "SELECT p.tender AS tender, p.tender_name AS name, p.kind AS kind, COUNT(*) AS n, " + I('SUM(p.amount_minor)') + ' AS amount, ' + I('SUM(p.tip_minor)') + " AS tips FROM payments p JOIN sales s ON s.id = p.sale WHERE s.outlet = {:o} AND s.day = {:d} AND s.training = 0 AND p.status = 'ok' GROUP BY p.tender, p.tender_name, p.kind ORDER BY amount DESC",
    { tender: '', name: '', kind: '', n: 0, amount: 0, tips: 0 },
    { o: outletId, d: day },
  );
  const ex = util.rows(app, 'SELECT kind, COUNT(*) AS n, ' + I('SUM(amount_minor)') + ' AS amount FROM exceptions WHERE outlet = {:o} AND day = {:d} GROUP BY kind', { kind: '', n: 0, amount: 0 }, { o: outletId, d: day });
  const exOf = (k) => ex.filter((x) => x.kind === k)[0] || { n: 0, amount: 0 };
  const shifts = util.rows(app, "SELECT z_number AS z, " + I('expected_minor') + ' AS expected, ' + I('counted_minor') + ' AS counted, ' + I('diff_minor') + " AS diff FROM cash_shifts WHERE outlet = {:o} AND day = {:d} AND status = 'closed' ORDER BY z_number", { z: 0, expected: 0, counted: 0, diff: 0 }, { o: outletId, d: day });
  const sales = s.n - rf.reopened;
  const net = s.net - (rf.amount - rf.tax);
  return {
    day: day,
    sales: sales,
    gross_minor: s.total,
    refunds_minor: rf.amount - rf.reopened_minor,
    reopened_minor: rf.reopened_minor,
    total_minor: s.total - rf.amount,
    net_minor: net,
    tax_minor: s.tax - rf.tax,
    discounts_minor: s.discounts,
    comps_minor: s.comps,
    service_minor: s.service,
    tips_minor: s.tips,
    rounding_minor: s.rounding,
    covers: s.covers,
    avg_check_minor: sales > 0 ? Math.round(net / sales) : 0,
    modes: modes.map((m) => ({ mode: m.mode, count: m.n, total_minor: m.total })),
    tenders: tenders.map((t) => ({ tender: t.tender, name: t.name, kind: t.kind, count: t.n, amount_minor: t.amount, tips_minor: t.tips })),
    voids: { count: exOf('void').n, amount_minor: exOf('void').amount },
    comps: { count: exOf('comp').n, amount_minor: exOf('comp').amount },
    discounts: { count: exOf('discount').n, amount_minor: exOf('discount').amount },
    refunds: { count: rf.n - rf.reopened, amount_minor: rf.amount - rf.reopened_minor },
    no_sales: exOf('no_sale').n,
    reopens: exOf('reopen').n,
    shifts: shifts.map((x) => ({ z_number: x.z, expected_minor: x.expected, counted_minor: x.counted, diff_minor: x.diff })),
    cash_diff_minor: shifts.reduce((a, x) => a + x.diff, 0),
  };
}

function dayView(app, r, withSummary) {
  const outlet = app.findRecordById('outlets', r.getString('outlet'));
  return {
    id: r.id,
    outlet: r.getString('outlet'),
    outlet_name: outlet.getString('name'),
    currency: outlet.getString('currency'),
    day: r.getString('day'),
    status: r.getString('status'),
    opened_at: r.getString('opened_at'),
    closed_at: r.getString('closed_at'),
    closed_by: r.getString('closed_by'),
    summary: r.getString('status') === 'closed' ? u().jsonOf(r, 'summary', {}) : withSummary ? summarize(app, r.getString('outlet'), r.getString('day')) : null,
    briefing: r.getString('briefing'),
    briefing_at: r.getString('briefing_at'),
    ask: L('lib_agent').view(r, 'briefing_requested'),
  };
}

/* ---------------------------------------------------------- exceptions */

/** Write an exception (inside the caller's transaction); the op sends it to your AI agent afterwards when switched on. */
function exception(c, e) {
  const util = u();
  const app = c.app;
  const settings = settingsOf(app, e.outlet);
  const r = util.newRecord(app, 'exceptions');
  r.set('outlet', e.outlet);
  r.set('day', current(app, e.outlet).getString('day'));
  r.set('kind', e.kind);
  r.set('check', e.check || '');
  r.set('sale', e.sale || '');
  r.set('shift', e.shift || '');
  r.set('label', util.clip(e.label || '', 200));
  r.set('amount_minor', Math.max(0, Math.round(e.amount_minor || 0)));
  r.set('staff', e.staff !== undefined ? e.staff : c.staffId || '');
  r.set('staff_name', util.clip(e.staff_name !== undefined && e.staff_name !== '' ? e.staff_name : c.isAgent ? 'Your AI agent' : c.name || '', 120));
  r.set('approver', util.clip(e.approver || '', 120));
  r.set('reason', util.clip(e.reason || '', 160));
  r.set('over', Math.round(e.amount_minor || 0) >= settings.exception_minor);
  r.set('agent_asks', {});
  app.save(r);
  if (Array.isArray(c.exceptions)) c.exceptions.push(r.id);
  return r;
}

/** After the op committed: ask your AI agent about exceptions over the threshold, when the owner switched that on. Never fails the op. */
function afterExceptions(app, ids) {
  if (!ids || ids.length === 0) return 0;
  let n = 0;
  try {
    if (!L('lib_agent').automatic(app, 'exception_review_auto')) return 0;
    for (const id of ids) {
      const r = u().byId(app, 'exceptions', id);
      if (r === null || !r.getBool('over')) continue;
      const a = L('lib_agent').ask(app, r, 'exception_review', { source: 'exception_review_auto', defer: true });
      if (a.asked || a.waiting) n++;
    }
  } catch (err) {
    console.error('[ro] exception review ask failed:', err);
  }
  return n;
}

function exceptionView(r) {
  return {
    id: r.id,
    outlet: r.getString('outlet'),
    day: r.getString('day'),
    kind: r.getString('kind'),
    check: r.getString('check'),
    sale: r.getString('sale'),
    shift: r.getString('shift'),
    label: r.getString('label'),
    amount_minor: r.getInt('amount_minor'),
    staff: r.getString('staff'),
    staff_name: r.getString('staff_name'),
    approver: r.getString('approver'),
    reason: r.getString('reason'),
    note: r.getString('note'),
    note_by: r.getString('note_by'),
    note_at: r.getString('note_at'),
    over: r.getBool('over'),
    at: r.getString('created'),
    ask: L('lib_agent').view(r, 'exception_review'),
  };
}

/* ------------------------------------------------------------------ ops */

/** days.current: the current trading day of an outlet, its figures so far and what blocks closing it. */
function currentOp(ctx, p) {
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const pk = peek(ctx.app, outlet.id);
  // After an early close sales land on the next trading day; today (and yesterday, in the reports) stay on the clock's.
  const clock = L('lib_outlets').today(ctx.app, outlet.id);
  const open = u().findMany(ctx.app, 'days', "outlet = {:o} && status = 'open' && day < {:d}", 'day', 0, { o: outlet.id, d: pk.day }).map((r) => r.getString('day'));
  return {
    id: pk.id,
    outlet: outlet.id,
    outlet_name: outlet.getString('name'),
    currency: outlet.getString('currency'),
    day: pk.day,
    status: 'open',
    opened_at: pk.opened_at,
    today: clock,
    after_early_close: pk.day > clock,
    earlier_open: open,
    summary: summarize(ctx.app, outlet.id, pk.day),
    blockers: blockers(ctx.app, outlet.id, pk.day),
    ask: pk.id !== '' ? L('lib_agent').view(ctx.app.findRecordById('days', pk.id), 'briefing_requested') : null,
    briefing: pk.id !== '' ? ctx.app.findRecordById('days', pk.id).getString('briefing') : '',
  };
}

/**
 * days.close: close a trading day (default the oldest open one, else the
 * current). Refused with day_blocked and the blockers while a register shift
 * is open or a check of that day is open.
 */
function closeOp(ctx, p) {
  const util = u();
  const outlet = L('lib_outlets').outletOf(ctx, p);
  let day = util.day(p, 'day', '');
  if (day === '') {
    const older = util.findMany(ctx.app, 'days', "outlet = {:o} && status = 'open'", 'day', 1, { o: outlet.id });
    day = older.length > 0 && older[0].getString('day') < peek(ctx.app, outlet.id).day ? older[0].getString('day') : peek(ctx.app, outlet.id).day;
  }
  let id = '';
  L('lib_checks_ops').tx(ctx, (c) => {
    let r = dayRec(c.app, outlet.id, day);
    if (r !== null && r.getString('status') === 'closed') throw util.fail(409, 'The trading day ' + day + ' is closed already.', 'day_closed', { day: dayView(c.app, r, false) });
    if (day > L('lib_outlets').today(c.app, outlet.id) && r === null) throw util.fail(409, 'The trading day ' + day + ' has not started.', 'invalid_param', { param: 'day' });
    const b = blockers(c.app, outlet.id, day);
    if (b.length > 0) {
      const nc = b.filter((x) => x.kind === 'check').length;
      const ns = b.filter((x) => x.kind === 'shift').length;
      const parts = [];
      if (nc > 0) parts.push(nc + ' open check' + (nc === 1 ? '' : 's'));
      if (ns > 0) parts.push(ns + ' open register' + (ns === 1 ? '' : 's'));
      throw util.fail(409, 'The day cannot close yet: ' + parts.join(' and ') + '.', 'day_blocked', { blockers: b });
    }
    if (r === null) r = makeDay(c.app, outlet.id, day);
    r.set('summary', summarize(c.app, outlet.id, day));
    r.set('status', 'closed');
    r.set('closed_at', util.nowIso());
    r.set('closed_by', util.clip(c.name || '', 160));
    c.app.save(r);
    L('lib_events').emit(c, 'day.closed', { outlet: outlet.id, day: day, record: dayView(c.app, r, false) });
    id = r.id;
  });
  const r = ctx.app.findRecordById('days', id);
  L('lib_audit').note(ctx, { collection: 'days', record: id, outlet: outlet.id, summary: 'Closed the trading day ' + day + ' of ' + outlet.getString('name') });
  if (L('lib_agent').automatic(ctx.app, 'briefing_on_day_close')) {
    try {
      L('lib_agent').ask(ctx.app, r, 'briefing_requested', { source: 'briefing_on_day_close', defer: true });
    } catch (err) {
      console.error('[ro] briefing ask failed:', err);
    }
  }
  return dayView(ctx.app, ctx.app.findRecordById('days', id), true);
}

function dayRef(ctx, p) {
  const util = u();
  const id = util.str(p, 'day_id', '') || util.str(p, 'day', '');
  if (id !== '' && !util.isDay(id)) {
    const r = util.byId(ctx.app, 'days', id);
    if (r === null) throw util.fail(404, 'No trading day ' + id + '. Run days.list.', 'not_found', { param: 'day' });
    L('lib_outlets').mustSee(ctx, r.getString('outlet'));
    return r;
  }
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const d = id !== '' ? id : peek(ctx.app, outlet.id).day;
  const r = dayRec(ctx.app, outlet.id, d);
  if (r === null) throw util.fail(404, 'Nothing was sold or opened on ' + d + ' at ' + outlet.getString('name') + '.', 'not_found', { param: 'day' });
  return r;
}

/** days.get: one trading day (its id, or outlet and day) with its figures, briefing and exceptions. */
function getOp(ctx, p) {
  const r = dayRef(ctx, p);
  const v = dayView(ctx.app, r, true);
  v.exceptions = u().findMany(ctx.app, 'exceptions', 'outlet = {:o} && day = {:d}', '-created', 200, { o: r.getString('outlet'), d: r.getString('day') }).map(exceptionView);
  return v;
}

/** days.list: the trading days of an outlet, newest first (the Z history). */
function listOp(ctx, p) {
  const util = u();
  const outlet = L('lib_outlets').pick(ctx, util.str(p, 'outlet', ''));
  if (outlet === null) return { days: [] };
  const pg = util.page(p, 30, 400);
  const rows = util.findMany(ctx.app, 'days', 'outlet = {:o}', '-day', pg.limit + pg.offset, { o: outlet.id }).slice(pg.offset);
  return { days: rows.map((r) => dayView(ctx.app, r, r.getString('status') === 'open')), currency: outlet.getString('currency') };
}

/** days.briefing-save: your AI agent's briefing of a trading day (3 to 5 sentences). */
function briefingSaveOp(ctx, p) {
  const util = u();
  const r = dayRef(ctx, { day_id: util.req(p, 'day') });
  const text = util.squash(util.text(p, 'text', 1500, ''));
  if (text.length < 40) throw util.fail(400, 'text is the briefing: three to five plain sentences.', 'missing_param', { param: 'text' });
  r.set('briefing', text);
  r.set('briefing_at', util.nowIso());
  ctx.app.save(r);
  // The person who asked reads the whole briefing (or the agent's --result, which the dispatcher puts in its place).
  L('lib_agent').end(ctx.app, r, 'briefing_requested', 'done', text);
  L('lib_audit').note(ctx, { collection: 'days', record: r.id, outlet: r.getString('outlet'), summary: 'Briefing for ' + r.getString('day') });
  return dayView(ctx.app, ctx.app.findRecordById('days', r.id), false);
}

/** days.ask-briefing: ask your AI agent to write the briefing of a trading day (once while one is open). */
function askBriefingOp(ctx, p) {
  const util = u();
  let r;
  const given = util.str(p, 'day', '');
  if (given !== '') r = dayRef(ctx, p);
  else {
    const outlet = L('lib_outlets').outletOf(ctx, p);
    const closed = util.findMany(ctx.app, 'days', "outlet = {:o} && status = 'closed'", '-day', 1, { o: outlet.id });
    r = closed.length > 0 ? closed[0] : current(ctx.app, outlet.id);
  }
  const a = L('lib_agent').ask(ctx, r, 'briefing_requested', { note: util.text(p, 'note', 500, ''), defer: true });
  L('lib_audit').note(ctx, { collection: 'days', record: r.id, outlet: r.getString('outlet'), summary: 'Asked your AI agent for the briefing of ' + r.getString('day') });
  const v = dayView(ctx.app, ctx.app.findRecordById('days', r.id), false);
  v.asked = a.asked === true || a.waiting === true;
  v.already = a.open === true;
  return v;
}

/** exceptions.list: voids, comps, discounts, refunds, no sales, cash differences and reopens of an outlet. */
function exceptionsListOp(ctx, p) {
  const util = u();
  const outlet = L('lib_outlets').pick(ctx, util.str(p, 'outlet', ''));
  if (outlet === null) return { exceptions: [], total: 0 };
  const where = ['outlet = {:o}'];
  const bind = { o: outlet.id };
  const day = util.day(p, 'day', '');
  const from = util.day(p, 'from', '');
  const to = util.day(p, 'to', '');
  if (day !== '') {
    where.push('day = {:d}');
    bind.d = day;
  }
  if (from !== '') {
    where.push('day >= {:f}');
    bind.f = from;
  }
  if (to !== '') {
    where.push('day <= {:t}');
    bind.t = to;
  }
  const staff = util.str(p, 'staff', '');
  if (staff !== '') {
    where.push('staff = {:st}');
    bind.st = staff;
  }
  const kind = util.oneOf(p, 'kind', LIST_KINDS, '');
  if (kind !== '') {
    where.push('kind = {:k}');
    bind.k = kind;
  }
  if (util.bool(p, 'over', false)) where.push('over = true');
  const pg = util.page(p, 100, 500);
  const rows = util.findMany(ctx.app, 'exceptions', where.join(' && '), '-created', pg.limit + pg.offset, bind).slice(pg.offset);
  return { exceptions: rows.map(exceptionView), total: rows.length + pg.offset, currency: outlet.getString('currency'), threshold_minor: settingsOf(ctx.app, outlet.id).exception_minor };
}

function exceptionRef(ctx, id) {
  const util = u();
  const r = util.byId(ctx.app, 'exceptions', String(id || ''));
  if (r === null) throw util.fail(404, 'No exception ' + id + '. Run exceptions.list.', 'not_found', { param: 'exception' });
  L('lib_outlets').mustSee(ctx, r.getString('outlet'));
  return r;
}

/** exceptions.get: one exception with the check or sale it names. */
function exceptionGetOp(ctx, p) {
  const util = u();
  const r = exceptionRef(ctx, util.req(p, 'exception'));
  const v = exceptionView(r);
  const outlet = ctx.app.findRecordById('outlets', r.getString('outlet'));
  v.currency = outlet.getString('currency');
  v.outlet_name = outlet.getString('name');
  const chk = r.getString('check') !== '' ? util.byId(ctx.app, 'checks', r.getString('check')) : null;
  v.check_summary = chk ? L('lib_checks').summary(chk) : null;
  const sale = r.getString('sale') !== '' ? util.byId(ctx.app, 'sales', r.getString('sale')) : null;
  v.sale_summary = sale ? L('lib_sales').summary(sale) : null;
  return v;
}

/** outlet.currency: an outlet that has sold or has open checks keeps its currency. */
function blockCurrency(ctx, payload) {
  const util = u();
  const id = payload && payload.outlet ? String(payload.outlet) : '';
  if (id === '') return null;
  const sold = util.count(ctx.app, 'SELECT COUNT(*) AS n FROM sales WHERE outlet = {:o}', { o: id });
  const open = util.count(ctx.app, "SELECT COUNT(*) AS n FROM checks WHERE outlet = {:o} AND status = 'open'", { o: id });
  if (sold > 0) return { block: 'This outlet has sales in ' + (payload.from || 'its currency') + ': its currency stays. Open a new outlet for another currency.' };
  if (open > 0) return { block: 'This outlet has open checks: settle them before changing the currency.' };
  return null;
}

/** exceptions.note: an explanation on an exception (your AI agent after exception_review, or a manager). */
function exceptionNoteOp(ctx, p) {
  const util = u();
  const r = exceptionRef(ctx, util.req(p, 'exception'));
  const text = util.squash(util.text(p, 'note', 2000, ''));
  if (text === '') throw util.fail(400, 'note is the explanation.', 'missing_param', { param: 'note' });
  r.set('note', text);
  r.set('note_by', ctx.isAgent ? 'Your AI agent' : util.clip(ctx.name || '', 120));
  r.set('note_at', util.nowIso());
  ctx.app.save(r);
  if (ctx.isAgent) L('lib_agent').end(ctx.app, r, 'exception_review', 'done', util.clip(text, 300));
  L('lib_audit').note(ctx, { collection: 'exceptions', record: r.id, outlet: r.getString('outlet'), summary: 'Note on ' + r.getString('kind') + ': ' + r.getString('label') });
  return exceptionView(ctx.app.findRecordById('exceptions', r.id));
}

/** exceptions.ask: ask your AI agent to explain one exception (once while an ask is open). */
function exceptionAskOp(ctx, p) {
  const util = u();
  const r = exceptionRef(ctx, util.req(p, 'exception'));
  const a = L('lib_agent').ask(ctx, r, 'exception_review', { note: util.text(p, 'note', 500, ''), defer: true });
  L('lib_audit').note(ctx, { collection: 'exceptions', record: r.id, outlet: r.getString('outlet'), summary: 'Asked your AI agent about ' + r.getString('kind') + ': ' + r.getString('label') });
  const v = exceptionView(ctx.app.findRecordById('exceptions', r.id));
  v.asked = a.asked === true || a.waiting === true;
  v.already = a.open === true;
  return v;
}

module.exports = {
  DEFAULTS: DEFAULTS,
  KINDS: KINDS,
  LIST_KINDS: LIST_KINDS,
  settingsOf: settingsOf,
  settingsSave: settingsSave,
  settingsGet: settingsGet,
  current: current,
  peek: peek,
  blockers: blockers,
  summarize: summarize,
  dayView: dayView,
  exception: exception,
  afterExceptions: afterExceptions,
  exceptionView: exceptionView,
  currentOp: currentOp,
  closeOp: closeOp,
  getOp: getOp,
  listOp: listOp,
  briefingSaveOp: briefingSaveOp,
  askBriefingOp: askBriefingOp,
  exceptionsListOp: exceptionsListOp,
  exceptionNoteOp: exceptionNoteOp,
  exceptionGetOp: exceptionGetOp,
  blockCurrency: blockCurrency,
  exceptionAskOp: exceptionAskOp,
};
