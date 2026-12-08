/// <reference path="../pb_data/types.d.ts" />
/**
 * Check operations that move money (cat_register_money.js), people only:
 * voids (a manager approves a void once the line was sent), discounts and
 * comps (within the role's limits, a manager above them), payments with
 * split tenders, tips and change, closing a check into its write-once sale,
 * taking a payment off (approval refund) and reopening a paid check
 * (approval reopen_check).
 *
 * Paying: each payment names a tender of the outlet. Card, wallet and QR
 * pay an exact amount (at most the balance). Cash pays what the guest hands
 * over: when it settles the rest of the check, the rest is rounded to the
 * outlet's smallest coin (only the cash part is ever rounded) and the
 * change is given back; a tip comes out of what was handed over. A cash
 * payment needs an open register shift on this device (or, in the back
 * office, of this member). When nothing is left to pay the check closes:
 * lib_sales.finalize writes the sale with its gapless number and hash.
 * Paying is idempotent with `key`: the same key again answers the state
 * after the first call; a paid check paid again answers its sale.
 */

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}
function C() {
  return L('lib_checks');
}
function tx(ctx, fn) {
  return L('lib_checks_ops').tx(ctx, fn);
}
function versionOf(p) {
  return u().num(p, 'expected_version', { whole: true, min: 0 });
}
function note(ctx, rec, words) {
  L('lib_audit').note(ctx, { collection: 'checks', record: rec.id, outlet: rec.getString('outlet'), summary: words });
}

/** The label of a reason code of a rule ('' when none given; 400 when unknown). */
function reasonLabel(app, rule, code, param) {
  const util = u();
  if (!code) return '';
  const all = L('lib_approve').reasonsOf(app, rule);
  const r = all.filter((x) => x.code === code)[0];
  if (r === undefined) throw util.fail(400, 'Pick a reason: ' + all.map((x) => x.code).join(', '), 'invalid_param', { param: param, reasons: all });
  return r.label;
}

/** Exceptions written during an op, sent to your AI agent afterwards when the owner switched that on. */
function startExceptions(ctx) {
  ctx.exceptions = [];
}
function endExceptions(ctx) {
  L('lib_days').afterExceptions(ctx.app, ctx.exceptions || []);
}

/* ---------------------------------------------------------------- voids */

/**
 * checks.void-line: void a sent line (or part of its quantity). A manager
 * approves unless the person's role may void after firing. The kitchen
 * hears check.voided.
 */
function voidLineOp(ctx, p) {
  const util = u();
  startExceptions(ctx);
  let words = '';
  const id = tx(ctx, (c) => {
    const rec = C().editable(c, util.req(p, 'check'), versionOf(p));
    let line = C().lineRef(c.app, rec, util.req(p, 'line'));
    const state = line.getString('state');
    if (state === 'void') throw util.fail(409, 'That line is voided already.', 'line_void');
    if (state === 'held') throw util.fail(409, line.getString('name') + ' was not sent yet: remove it instead.', 'line_unsent');
    const qty = util.int(p, 'qty', line.getInt('qty'), 1, line.getInt('qty'));
    const why = reasonLabel(c.app, 'void_fired', util.str(p, 'void_reason', ''), 'void_reason');
    const ap = L('lib_approve').need(c, { rule: 'void_fired', when: true });
    const totals = util.jsonOf(rec, 'totals', {}) || {};
    const lt = (totals.lines || []).filter((x) => x.key === line.id)[0];
    const lineNet = lt ? lt.net + lt.tax_added : line.getInt('unit_minor') * line.getInt('qty');
    const amount = Math.round((lineNet * qty) / line.getInt('qty'));
    if (qty < line.getInt('qty')) {
      // Void part: the rest stays as it was; a copy carries the voided quantity.
      const rest = line;
      rest.set('qty', line.getInt('qty') - qty);
      c.app.save(rest);
      const copy = util.newRecord(c.app, 'check_lines');
      for (const f of ['check', 'item', 'name', 'kitchen_name', 'unit_minor', 'base_minor', 'mods', 'parts', 'seat', 'course', 'state', 'fired_at', 'fire_at', 'ready_at', 'note', 'tax_class', 'station', 'prep_min', 'allergens', 'discount', 'comp', 'price_level', 'sort', 'added_by', 'added_kind']) copy.set(f, rest.get(f));
      copy.set('qty', qty);
      copy.set('hold', false);
      c.app.save(copy);
      line = copy;
    }
    const reason = ap ? ap.reason.label : why;
    line.set('state', 'void');
    line.set('void_reason', util.clip(reason, 160));
    line.set('voided_by', util.clip(c.name || '', 120));
    line.set('voided_at', util.nowIso());
    line.set('approver', ap ? util.clip(ap.approver.name, 120) : '');
    c.app.save(line);
    C().commit(c.app, rec);
    L('lib_days').exception(c, { kind: 'void', outlet: rec.getString('outlet'), check: rec.id, label: qty + ' x ' + line.getString('name'), amount_minor: amount, approver: ap ? ap.approver.name : '', reason: reason });
    L('lib_events').emit(c, 'check.voided', { check: C().summary(rec), lines: [C().lineView(line, null)], whole: false });
    words = 'Voided ' + qty + ' x ' + line.getString('name') + ' on check ' + rec.getInt('number') + (reason !== '' ? ' (' + reason + ')' : '');
    return rec.id;
  });
  endExceptions(ctx);
  const rec = ctx.app.findRecordById('checks', id);
  note(ctx, rec, words);
  return C().view(ctx.app, rec);
}

/** checks.void: void a whole open check (no payments on it). A manager approves when anything was sent. */
function voidOp(ctx, p) {
  const util = u();
  startExceptions(ctx);
  let words = '';
  const id = tx(ctx, (c) => {
    const rec = C().editable(c, util.req(p, 'check'), versionOf(p));
    if (C().paymentRecs(c.app, rec.id, false).length > 0) throw util.fail(409, 'This check has payments: take them off first.', 'has_payments');
    const lines = C().lineRecs(c.app, rec.id).filter((l) => l.getString('state') !== 'void');
    const sent = lines.filter((l) => l.getString('state') !== 'held');
    const why = reasonLabel(c.app, 'void_fired', util.str(p, 'void_reason', ''), 'void_reason');
    const ap = L('lib_approve').need(c, { rule: 'void_fired', when: sent.length > 0 });
    const reason = ap ? ap.reason.label : why;
    const totals = util.jsonOf(rec, 'totals', {}) || {};
    let amount = 0;
    for (const l of sent) {
      const lt = (totals.lines || []).filter((x) => x.key === l.id)[0];
      amount += lt ? lt.net + lt.tax_added : l.getInt('unit_minor') * l.getInt('qty');
    }
    const now = util.nowIso();
    for (const l of lines) {
      l.set('state', 'void');
      l.set('void_reason', util.clip(reason, 160));
      l.set('voided_by', util.clip(c.name || '', 120));
      l.set('voided_at', now);
      l.set('approver', ap ? util.clip(ap.approver.name, 120) : '');
      c.app.save(l);
    }
    rec.set('status', 'void');
    rec.set('closed_at', now);
    C().commit(c.app, rec);
    if (sent.length > 0) L('lib_days').exception(c, { kind: 'void', outlet: rec.getString('outlet'), check: rec.id, label: 'Check ' + rec.getInt('number') + ' (' + sent.length + ' sent line' + (sent.length === 1 ? '' : 's') + ')', amount_minor: amount, approver: ap ? ap.approver.name : '', reason: reason });
    L('lib_events').emit(c, 'check.voided', { check: C().summary(rec), lines: lines.map((l) => C().lineView(l, null)), whole: true });
    words = 'Voided check ' + rec.getInt('number') + (reason !== '' ? ' (' + reason + ')' : '');
    return rec.id;
  });
  endExceptions(ctx);
  const rec = ctx.app.findRecordById('checks', id);
  note(ctx, rec, words);
  return C().view(ctx.app, rec);
}

/* ------------------------------------------------------ discounts, comps */

function presetRef(app, id, outletId) {
  const util = u();
  const r = util.byId(app, 'discount_presets', id);
  if (r === null || !r.getBool('active')) throw util.fail(404, 'No discount ' + id + '. Run discounts.list.', 'not_found', { param: 'preset' });
  const outs = util.jsonOf(r, 'outlets', []) || [];
  if (outs.length > 0 && outs.indexOf(outletId) < 0) throw util.fail(400, r.getString('name') + ' is not used at this outlet.', 'invalid_param', { param: 'preset' });
  return r;
}

/**
 * checks.discount: a discount on one line or on the whole check (preset,
 * or kind pct with value, or kind amount with amount). Over the person's
 * percentage limit a manager approves. remove true takes it off.
 */
function discountOp(ctx, p) {
  const util = u();
  let words = '';
  const id = tx(ctx, (c) => {
    const rec = C().editable(c, util.req(p, 'check'), versionOf(p));
    const lineId = util.str(p, 'line', '');
    const line = lineId !== '' ? C().lineRef(c.app, rec, lineId) : null;
    if (line !== null && line.getString('state') === 'void') throw util.fail(409, 'That line is voided.', 'line_void');
    if (util.bool(p, 'remove', false)) {
      if (line !== null) {
        line.set('discount', null);
        c.app.save(line);
      } else rec.set('discounts', []);
      C().commit(c.app, rec);
      words = 'Took the discount off ' + (line !== null ? line.getString('name') + ' on ' : '') + 'check ' + rec.getInt('number');
      return rec.id;
    }
    const outlet = c.app.findRecordById('outlets', rec.getString('outlet'));
    let kind = util.oneOf(p, 'kind', ['pct', 'amount'], '');
    let pct = util.num(p, 'value', { min: 0, max: 100 });
    let amount = util.money(p, 'amount', outlet.getString('currency'));
    let name = util.text(p, 'name', 80, '');
    const presetId = util.str(p, 'preset', '');
    if (presetId !== '') {
      const pr = presetRef(c.app, presetId, outlet.id);
      if (pr.getString('kind') === 'comp') throw util.fail(400, pr.getString('name') + ' is a comp: use checks.comp.', 'invalid_param', { param: 'preset' });
      kind = pr.getString('kind');
      name = pr.getString('name');
      if (kind === 'pct') pct = pr.getFloat('value');
      else amount = Math.round(pr.getFloat('value'));
    }
    if (kind === '') throw util.fail(400, 'Give a preset, or kind pct with value, or kind amount with amount.', 'missing_param', { param: 'kind' });
    const totals = util.jsonOf(rec, 'totals', {}) || {};
    let base;
    if (line !== null) base = line.getInt('unit_minor') * line.getInt('qty');
    else base = (totals.lines || []).reduce((s, x) => s + x.gross - x.comp - x.line_discount, 0);
    let d;
    let share;
    if (kind === 'pct') {
      if (pct === null || pct <= 0) throw util.fail(400, 'value is the percentage off (more than 0, at most 100).', 'missing_param', { param: 'value' });
      if (Math.round(pct * 100) !== pct * 100) throw util.fail(400, 'value has at most two decimals.', 'invalid_param', { param: 'value' });
      d = { kind: 'pct', bp: Math.round(pct * 100) };
      share = pct;
    } else {
      if (amount === null || amount <= 0) throw util.fail(400, 'amount is the money off, e.g. 5.00.', 'missing_param', { param: 'amount' });
      d = { kind: 'amount', minor: amount };
      share = base > 0 ? Math.min(100, (amount * 100) / base) : 100;
    }
    const ap = L('lib_approve').need(c, { rule: 'discount_over', pct: share });
    d.name = name !== '' ? name : kind === 'pct' ? pct + '% off' : 'Discount';
    d.preset = presetId;
    d.by = c.name || '';
    d.staff = c.staffId || '';
    d.approver = ap ? ap.approver.name : '';
    d.reason = ap ? ap.reason.label : '';
    if (line !== null) {
      line.set('discount', d);
      c.app.save(line);
    } else rec.set('discounts', [d]);
    C().commit(c.app, rec);
    words = 'Discount ' + d.name + ' on ' + (line !== null ? line.getString('name') + ', ' : '') + 'check ' + rec.getInt('number');
    return rec.id;
  });
  const rec = ctx.app.findRecordById('checks', id);
  note(ctx, rec, words);
  return C().view(ctx.app, rec);
}

/** checks.comp: give lines free (or take the comp off with remove true). Over the person's comp limit a manager approves. */
function compOp(ctx, p) {
  const util = u();
  let words = '';
  const id = tx(ctx, (c) => {
    const rec = C().editable(c, util.req(p, 'check'), versionOf(p));
    let ids = (util.list(p, 'lines') || []).map((x) => String(x));
    if (ids.length === 0 && util.str(p, 'line', '') !== '') ids = [util.str(p, 'line', '')];
    if (ids.length === 0) throw util.fail(400, 'Give the line (or lines) to comp.', 'missing_param', { param: 'lines' });
    const lines = ids.map((x) => C().lineRef(c.app, rec, x));
    if (lines.some((l) => l.getString('state') === 'void')) throw util.fail(409, 'A voided line cannot be comped.', 'line_void');
    if (util.bool(p, 'remove', false)) {
      for (const l of lines) {
        l.set('comp', false);
        l.set('comp_reason', '');
        l.set('comp_by', '');
        c.app.save(l);
      }
      C().commit(c.app, rec);
      words = 'Took the comp off ' + lines.length + ' line' + (lines.length === 1 ? '' : 's') + ' on check ' + rec.getInt('number');
      return rec.id;
    }
    const amount = lines.reduce((s, l) => s + (l.getBool('comp') ? 0 : l.getInt('unit_minor') * l.getInt('qty')), 0);
    const why = reasonLabel(c.app, 'comp_over', util.str(p, 'comp_reason', ''), 'comp_reason');
    const ap = L('lib_approve').need(c, { rule: 'comp_over', amount_minor: amount });
    const reason = ap ? ap.reason.label : why;
    for (const l of lines) {
      l.set('comp', true);
      l.set('comp_reason', util.clip(reason, 160));
      l.set('comp_by', util.clip((c.name || '') + (ap ? ' (approved by ' + ap.approver.name + ')' : ''), 120));
      l.set('approver', ap ? util.clip(ap.approver.name, 120) : l.getString('approver'));
      c.app.save(l);
    }
    C().commit(c.app, rec);
    words = 'Comped ' + lines.map((l) => l.getString('name')).join(', ') + ' on check ' + rec.getInt('number') + (reason !== '' ? ' (' + reason + ')' : '');
    return rec.id;
  });
  const rec = ctx.app.findRecordById('checks', id);
  note(ctx, rec, words);
  return C().view(ctx.app, rec);
}

/* ------------------------------------------------------------- payments */

/** Order types that are sent to the kitchen when they are paid (the register's counter mode). */
const SEND_ON_PAY = ['counter', 'takeaway'];

function readPayment(raw, i) {
  const util = u();
  const at = 'payments[' + i + ']';
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw util.fail(400, at + ' must be an object like {"tender":"cash","tendered_minor":5000}.', 'invalid_param', { param: 'payments' });
  util.keysOnly(raw, ['tender', 'amount_minor', 'tip_minor', 'tendered_minor', 'ref'], at);
  const n = (k) => {
    if (raw[k] === undefined || raw[k] === null || raw[k] === '') return null;
    const v = Number(raw[k]);
    if (!Number.isInteger(v) || v < 0) throw util.fail(400, at + '.' + k + ' is a whole number of minor units (cents), at least 0.', 'invalid_param', { param: 'payments' });
    return v;
  };
  const tender = String(raw.tender || '').trim();
  if (tender === '') throw util.fail(400, at + '.tender is the code of one of the outlet\'s tenders.', 'invalid_param', { param: 'payments' });
  return { tender: tender, amount_minor: n('amount_minor'), tip_minor: n('tip_minor') || 0, tendered_minor: n('tendered_minor'), ref: util.clip(util.squash(String(raw.ref || '')), 120) };
}

/**
 * Take payments on an open check inside the caller's transaction; close it
 * when nothing is left. Answers { closed, sale, change_minor, made }.
 */
function payIn(c, rec, list, o) {
  const util = u();
  const app = c.app;
  const opts = o || {};
  const outlet = app.findRecordById('outlets', rec.getString('outlet'));
  const tenders = (util.jsonOf(outlet, 'tenders', []) || []).filter((t) => t && t.active !== false);
  const rounding = util.jsonOf(outlet, 'rounding', {}) || {};
  const calc = L('lib_calc');
  // Priced once: payments never change the priced lines, so the money state is all that moves below.
  const paid0 = C().paymentRecs(app, rec.id, false);
  const lines0 = C().lineRecs(app, rec.id);
  const totals = C().reprice(app, rec, lines0, paid0);
  if (opts.expected_total !== null && opts.expected_total !== undefined && opts.expected_total !== totals.total_minor) {
    throw util.fail(409, 'The total changed to ' + L('lib_money').format(totals.total_minor, outlet.getString('currency')) + '. Check it with the guest and pay again.', 'total_changed', { total_minor: totals.total_minor, totals: totals });
  }
  let balance = totals.money.balance;
  let change = 0;
  const made = [];
  const madeRecs = [];
  const who = C().actor(c);
  list.forEach((raw, i) => {
    const pay = readPayment(raw, i);
    if (balance <= 0) throw util.fail(409, 'Nothing is left to pay on this check.', 'paid_already');
    const t = tenders.filter((x) => x.code === pay.tender)[0];
    if (t === undefined) throw util.fail(400, 'Unknown tender ' + pay.tender + '. Tenders here: ' + tenders.map((x) => x.code).join(', '), 'invalid_param', { param: 'payments' });
    let applied;
    let rnd = 0;
    let chg = 0;
    let tendered;
    let shift = '';
    const tip = pay.tip_minor;
    const sh = L('lib_cash').shiftFor(c, rec.getString('outlet'));
    if (sh !== null) shift = sh.id;
    if (t.kind === 'cash') {
      if (sh === null) throw util.fail(409, 'Open the cash drawer (start a register shift) before taking cash.', 'no_shift');
      const cd = calc.cashDue(balance, rounding.cash_step_minor || 0, rounding.mode || 'nearest');
      tendered = pay.tendered_minor !== null ? pay.tendered_minor : pay.amount_minor !== null ? pay.amount_minor + tip : cd.rounded + tip;
      if (tendered - tip >= cd.rounded) {
        applied = cd.rounded;
        rnd = cd.rounding;
        chg = tendered - tip - applied;
      } else {
        applied = tendered - tip;
        if (applied <= 0) throw util.fail(400, 'The cash handed over does not cover the tip.', 'invalid_param', { param: 'payments' });
      }
    } else {
      applied = pay.amount_minor !== null ? pay.amount_minor : balance;
      if (applied <= 0) throw util.fail(400, 'A payment is more than 0.', 'invalid_param', { param: 'payments' });
      if (applied > balance) throw util.fail(409, 'That is more than the ' + L('lib_money').format(balance, outlet.getString('currency')) + ' left to pay.', 'overpay', { balance_minor: balance });
      tendered = applied + tip;
    }
    const r = util.newRecord(app, 'payments');
    r.set('check', rec.id);
    r.set('shift', shift);
    r.set('tender', t.code);
    r.set('tender_name', util.clip(t.name || t.code, 80));
    r.set('kind', t.kind || 'other');
    r.set('amount_minor', applied);
    r.set('tip_minor', tip);
    r.set('tendered_minor', tendered);
    r.set('change_minor', chg);
    r.set('rounding_minor', rnd);
    r.set('ref', pay.ref);
    r.set('status', 'ok');
    r.set('staff', who.staff);
    r.set('staff_name', util.clip(who.name, 120));
    r.set('device', c.deviceId || '');
    r.set('at', util.nowIso());
    r.set('key', opts.key ? util.clip(opts.key + ':' + i, 64) : '');
    r.set('training', rec.getBool('training'));
    // Saved below: once with the sale when this closes the check, else as it is.
    r.set('id', util.newId());
    made.push(r.id);
    madeRecs.push(r);
    balance = balance + rnd - applied;
    change += chg;
  });
  const pays = paid0.concat(madeRecs);
  const money = C().remoney(rec, totals, pays).money || { balance: 1 };
  rec.set('version', rec.getInt('version') + 1);
  let sale = null;
  let sent = [];
  let closing = rec;
  if (money.balance <= 0) {
    // Quick service: a paid counter or takeaway order goes to the kitchen at payment
    // (every unsent line not held back on purpose), so nobody presses Send before Pay.
    if (SEND_ON_PAY.indexOf(rec.getString('mode')) >= 0 && lines0.some((l) => l.getString('state') === 'held' && !l.getBool('hold'))) {
      // The check as held here (priced, paid, not saved yet); the send saves it.
      sent = C().fire(c, rec.id, { rec: rec, recs: lines0, save: false }).fired;
    }
    // The sale's close saves the check and the new payments (each once, with the sale).
    sale = L('lib_sales').finalize(c, closing, { pays: pays });
  } else {
    for (const r of madeRecs) app.save(r);
    app.save(rec);
  }
  return { closed: sale !== null, sale: sale, change_minor: change, made: made, sent: sent };
}

function payAnswer(app, checkId, out, replayed) {
  const rec = app.findRecordById('checks', checkId);
  const v = C().view(app, rec);
  const saleId = rec.getString('sale');
  return {
    check: v,
    closed: rec.getString('status') === 'paid',
    sale: saleId !== '' ? L('lib_sales').view(app, app.findRecordById('sales', saleId)) : null,
    change_minor: out ? out.change_minor : 0,
    sent: out && out.sent ? out.sent : [],
    balance_minor: v.money.balance,
    replayed: replayed === true,
  };
}

/**
 * checks.pay: payments on a check (split tenders, tips, change); it closes
 * when fully paid. expected_total refuses a total that moved (total_changed);
 * key makes a repeat of the same call harmless.
 */
function payOp(ctx, p) {
  const util = u();
  const id = util.req(p, 'check');
  const list = util.list(p, 'payments') || [];
  const key = util.text(p, 'key', 60, '');
  const expectedTotal = util.num(p, 'expected_total', { whole: true });
  const first = C().seen(ctx, id);
  if (key !== '' && util.findOne(ctx.app, 'payments', 'check = {:c} && key = {:k}', { c: first.id, k: key + ':0' }) !== null) return payAnswer(ctx.app, first.id, null, true);
  if (first.getString('status') === 'paid') {
    if (list.length === 0) return payAnswer(ctx.app, first.id, null, true);
    throw util.fail(409, 'Check ' + first.getInt('number') + ' is paid and closed.', 'check_closed');
  }
  startExceptions(ctx);
  const out = tx(ctx, (c) => {
    const rec = C().editable(c, id, versionOf(p));
    return payIn(c, rec, list, { key: key, expected_total: expectedTotal });
  });
  endExceptions(ctx);
  const rec = ctx.app.findRecordById('checks', first.id);
  note(ctx, rec, (out.made.length > 0 ? 'Took ' + out.made.length + ' payment' + (out.made.length === 1 ? '' : 's') + ' on check ' + rec.getInt('number') : 'Settled check ' + rec.getInt('number')) + (out.closed ? ' and closed it' : '') + (out.sent.length > 0 ? ', sending ' + out.sent.length + ' line' + (out.sent.length === 1 ? '' : 's') + ' to the kitchen' : ''));
  return payAnswer(ctx.app, first.id, out, false);
}

/** Contract (phase1-contract 3): pay a check in full with these payments, or refuse (balance_due). Inside the caller's transaction. */
function closeWithPayments(ctx, checkId, payments, expectedVersion) {
  const util = u();
  const rec = C().ref(ctx.app, checkId);
  if (rec.getString('status') === 'paid') return { check: rec, sale: ctx.app.findRecordById('sales', rec.getString('sale')) };
  C().expectVersion(ctx.app, rec, expectedVersion);
  const out = payIn(ctx, rec, payments || [], {});
  if (!out.closed) throw util.fail(409, 'The payments do not cover the check.', 'balance_due');
  return { check: ctx.app.findRecordById('checks', rec.id), sale: out.sale };
}

/** checks.void-payment: take a payment off an open check (money goes back: approval refund). */
function voidPaymentOp(ctx, p) {
  const util = u();
  let words = '';
  const id = tx(ctx, (c) => {
    const rec = C().editable(c, util.req(p, 'check'), versionOf(p));
    const pay = util.byId(c.app, 'payments', util.req(p, 'payment'));
    if (pay === null || pay.getString('check') !== rec.id) throw util.fail(404, 'No such payment on this check.', 'not_found', { param: 'payment' });
    if (pay.getString('status') !== 'ok') throw util.fail(409, 'That payment is off already.', 'conflict');
    const ap = c.ap.approval;
    pay.set('status', 'void');
    pay.set('void_reason', util.clip(ap ? ap.reason.label + ' (approved by ' + ap.approver.name + ')' : c.name || '', 160));
    c.app.save(pay);
    C().commit(c.app, rec);
    words = 'Took a ' + pay.getString('tender_name') + ' payment off check ' + rec.getInt('number');
    return rec.id;
  });
  const rec = ctx.app.findRecordById('checks', id);
  note(ctx, rec, words);
  return C().view(ctx.app, rec);
}

/**
 * checks.reopen: a paid check opens again (approval reopen_check) while its
 * trading day is open. The sale stays as written and is reversed by a
 * refund of kind reopen; the payments stay on the check, so closing it again
 * writes a new sale with them.
 */
function reopenOp(ctx, p) {
  const util = u();
  startExceptions(ctx);
  let words = '';
  const id = tx(ctx, (c) => {
    const rec = C().seen(c, util.req(p, 'check'));
    if (rec.getString('status') !== 'paid') throw util.fail(409, 'Only a paid check is reopened.', 'not_paid');
    const sale = c.app.findRecordById('sales', rec.getString('sale'));
    const day = util.findOne(c.app, 'days', 'outlet = {:o} && day = {:d}', { o: sale.getString('outlet'), d: sale.getString('day') });
    if (day !== null && day.getString('status') === 'closed') throw util.fail(409, 'The trading day ' + sale.getString('day') + ' is closed: refund the sale instead.', 'day_closed');
    if (sale.getInt('refunded_minor') > 0) throw util.fail(409, 'This sale was refunded already: it cannot be reopened.', 'refunded');
    const ap = c.ap.approval;
    L('lib_sales').reverse(c, sale, ap);
    for (const pay of C().paymentRecs(c.app, rec.id, false)) {
      pay.set('sale', '');
      c.app.save(pay);
    }
    rec.set('status', 'open');
    rec.set('sale', '');
    rec.set('closed_at', '');
    C().commit(c.app, rec);
    L('lib_days').exception(c, { kind: 'reopen', outlet: rec.getString('outlet'), check: rec.id, sale: sale.id, label: 'Check ' + rec.getInt('number') + ', receipt ' + sale.getString('receipt_no'), amount_minor: sale.getInt('total_minor'), approver: ap ? ap.approver.name : '', reason: ap ? ap.reason.label : '' });
    L('lib_events').emit(c, 'check.reopened', { check: C().summary(rec), sale: sale.id });
    words = 'Reopened check ' + rec.getInt('number') + ' (receipt ' + sale.getString('receipt_no') + ' reversed)';
    return rec.id;
  });
  endExceptions(ctx);
  const rec = ctx.app.findRecordById('checks', id);
  note(ctx, rec, words);
  return C().view(ctx.app, rec);
}

module.exports = {
  voidLineOp: voidLineOp,
  voidOp: voidOp,
  discountOp: discountOp,
  compOp: compOp,
  payIn: payIn,
  payOp: payOp,
  closeWithPayments: closeWithPayments,
  voidPaymentOp: voidPaymentOp,
  reopenOp: reopenOp,
};
