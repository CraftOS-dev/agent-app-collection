/// <reference path="../pb_data/types.d.ts" />
/**
 * The sales record and receipts (BUILD_SPEC 7).
 *
 * A sale is written once, when a check is paid in full (finalize, inside
 * the payment's transaction): a gapless number per outlet from the kernel
 * counters (a failed close takes no number), the trading day, a snapshot of
 * the lines, payments, taxes and totals, the receipt header, and a SHA-256
 * hash chained to the outlet's previous sale (prev_hash, hash). Training
 * sales have their own numbers and chain, print TRAINING and never count.
 * Only refunded_minor, printed and receipt_email change afterwards.
 *
 * Refunds are their own records referencing the sale, numbered and chained
 * the same way. Reopening a paid check reverses its sale with a refund of
 * kind reopen (no money moves: the payments stay on the check).
 *
 * Receipts print from the outlet's receipt settings and the country legends
 * (58 or 80 mm); a reprint says COPY; every receipt carries the e-receipt
 * QR code (a public page by the sale's token).
 */

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}

function pad6(n) {
  const s = String(n);
  return s.length >= 6 ? s : '000000'.slice(s.length) + s;
}

/** JSON with keys sorted at every level (what the hash covers, the same before and after storage). */
function canonical(v) {
  if (v === null || v === undefined) return 'null';
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
  if (typeof v === 'object') {
    const keys = Object.keys(v).sort();
    return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
  }
  return JSON.stringify(v);
}

/** What a sale's hash covers (every figure and snapshot that prints). */
function saleBody(s) {
  return {
    outlet: s.outlet,
    number: s.number,
    receipt_no: s.receipt_no,
    day: s.day,
    check: s.check,
    mode: s.mode,
    currency: s.currency,
    total_minor: s.total_minor,
    net_minor: s.net_minor,
    tax_minor: s.tax_minor,
    discount_minor: s.discount_minor,
    comp_minor: s.comp_minor,
    service_minor: s.service_minor,
    tips_minor: s.tips_minor,
    rounding_minor: s.rounding_minor,
    paid_minor: s.paid_minor,
    training: s.training,
    staff: s.staff,
    closed_at: s.closed_at,
    lines: s.lines,
    payments: s.payments,
    tax: s.tax,
  };
}

function refundBody(r) {
  return { outlet: r.outlet, sale: r.sale, number: r.number, refund_no: r.refund_no, day: r.day, kind: r.kind, lines: r.lines, amount_minor: r.amount_minor, tax_minor: r.tax_minor, tender: r.tender, reason: r.reason, staff: r.staff, approver: r.approver, at: r.at, training: r.training };
}

function hashOf(prev, body) {
  return u().sha(prev + '|' + canonical(body));
}

/** The receipt header as it stands now (kept on the sale so a reprint matches). */
function header(app, outlet) {
  const util = u();
  const s = L('lib_settings').row(app);
  const rc = util.jsonOf(outlet, 'receipt', {}) || {};
  return {
    business: s.getString('business_name'),
    outlet: outlet.getString('name'),
    code: outlet.getString('code'),
    address: outlet.getString('address'),
    city: outlet.getString('city'),
    phone: outlet.getString('phone'),
    email: outlet.getString('email'),
    tax_id_label: outlet.getString('tax_id_label'),
    tax_id: outlet.getString('tax_id'),
    lines: Array.isArray(rc.header) ? rc.header : typeof rc.header === 'string' && rc.header !== '' ? [rc.header] : [],
    footer: Array.isArray(rc.footer) ? rc.footer : typeof rc.footer === 'string' && rc.footer !== '' ? [rc.footer] : [],
    legends: Array.isArray(rc.legends) ? rc.legends : [],
    show_tax_breakdown: rc.show_tax_breakdown !== false,
    currency: outlet.getString('currency'),
    locale: outlet.getString('locale'),
    timezone: outlet.getString('timezone'),
  };
}

function lineSnap(r, lt) {
  const util = u();
  const d = util.jsonOf(r, 'discount', null);
  return {
    key: r.id,
    item: r.getString('item'),
    name: r.getString('name'),
    qty: r.getInt('qty'),
    unit_minor: r.getInt('unit_minor'),
    mods: (util.jsonOf(r, 'mods', []) || []).map((m) => ({ name: m.name || '', delta_minor: m.delta_minor || 0 })),
    seat: r.getInt('seat'),
    course: r.getString('course'),
    tax_class: r.getString('tax_class'),
    station: r.getString('station'),
    gross: lt ? lt.gross : 0,
    comp: lt ? lt.comp : 0,
    line_discount: lt ? lt.line_discount : 0,
    check_discount: lt ? lt.check_discount : 0,
    net: lt ? lt.net : 0,
    tax_included: lt ? lt.tax_included : 0,
    tax_added: lt ? lt.tax_added : 0,
    discount: d ? d.name || '' : '',
    comp_reason: r.getBool('comp') ? r.getString('comp_reason') : '',
  };
}

function paySnap(p) {
  return {
    id: p.id,
    tender: p.getString('tender'),
    tender_name: p.getString('tender_name'),
    kind: p.getString('kind'),
    amount_minor: p.getInt('amount_minor'),
    tip_minor: p.getInt('tip_minor'),
    tendered_minor: p.getInt('tendered_minor'),
    change_minor: p.getInt('change_minor'),
    rounding_minor: p.getInt('rounding_minor'),
    ref: p.getString('ref'),
    at: p.getString('at'),
    staff_name: p.getString('staff_name'),
  };
}

/** The last hash of an outlet's chain of sales (or refunds), '' at the start. */
function lastHash(app, table, outletId, training) {
  const r = u().one(app, 'SELECT hash FROM ' + table + ' WHERE outlet = {:o} AND training = {:t} ORDER BY number DESC LIMIT 1', { hash: '' }, { o: outletId, t: training });
  return r === null ? '' : r.hash;
}

/**
 * Close a fully paid check into its sale (inside the payment's transaction):
 * number, hash, snapshots; the check becomes paid; discount and comp
 * exceptions are written; check.closed is emitted.
 */
function finalize(c, rec, o) {
  const util = u();
  const opts = o || {};
  const app = c.app;
  const C = L('lib_checks');
  const outlet = app.findRecordById('outlets', rec.getString('outlet'));
  // No sale is written where the law asks for a fiscal device and none is connected (lib_fiscal).
  L('lib_fiscal').gate(app, outlet.id);
  const totals = util.jsonOf(rec, 'totals', {}) || {};
  const byKey = {};
  for (const lt of totals.lines || []) byKey[lt.key] = lt;
  const lines = C.lineRecs(app, rec.id).filter((r) => r.getString('state') !== 'void');
  // The check's ok payments: given by the payment that closes it (new ones not saved yet), else read.
  const pays = opts.pays ? opts.pays.filter((p) => p.getString('status') === 'ok') : C.paymentRecs(app, rec.id, false);
  const training = rec.getBool('training');
  const day = L('lib_days').current(app, outlet.id).getString('day');
  const number = util.nextNumber(app, (training ? 'training:' : 'sale:') + outlet.id);
  const code = outlet.getString('code') || 'R';
  const money = totals.money || L('lib_calc').settle(totals, []);
  const now = util.nowIso();
  const s = {
    outlet: outlet.id,
    number: number,
    receipt_no: (training ? 'TR-' : '') + code + '-' + pad6(number),
    day: day,
    check: rec.id,
    mode: rec.getString('mode'),
    currency: outlet.getString('currency'),
    total_minor: totals.total_minor || 0,
    net_minor: totals.net_minor || 0,
    tax_minor: totals.tax_minor || 0,
    discount_minor: totals.discounts_minor || 0,
    comp_minor: totals.comps_minor || 0,
    service_minor: totals.service_minor || 0,
    tips_minor: money.tips || 0,
    rounding_minor: money.rounding || 0,
    paid_minor: money.paid || 0,
    training: training,
    staff: rec.getString('staff'),
    closed_at: now,
    lines: lines.map((r) => lineSnap(r, byKey[r.id])),
    payments: pays.map(paySnap),
    tax: totals.taxes || [],
  };
  const prev = lastHash(app, 'sales', outlet.id, training);
  const sale = util.newRecord(app, 'sales');
  for (const k of Object.keys(s)) sale.set(k, s[k]);
  sale.set('totals', totals);
  sale.set('covers', rec.getInt('covers'));
  sale.set('channel', rec.getString('channel'));
  sale.set('source', rec.getString('source'));
  sale.set('table_label', rec.getString('table_label'));
  sale.set('staff_name', rec.getString('staff_name'));
  sale.set('device', c.deviceId || rec.getString('device'));
  sale.set('header', header(app, outlet));
  sale.set('prev_hash', prev);
  sale.set('hash', hashOf(prev, saleBody(s)));
  sale.set('refunded_minor', 0);
  sale.set('token', util.token(24));
  sale.set('printed', 0);
  app.save(sale);
  for (const p of pays) {
    p.set('sale', sale.id);
    app.save(p);
  }
  rec.set('status', 'paid');
  rec.set('closed_at', now);
  rec.set('sale', sale.id);
  rec.set('version', rec.getInt('version') + 1);
  app.save(rec);
  // Exceptions: every discount and comp the sale carries, with who gave it.
  const days = L('lib_days');
  for (const r of lines) {
    const lt = byKey[r.id];
    if (!lt) continue;
    if (lt.comp > 0) days.exception(c, { kind: 'comp', outlet: outlet.id, check: rec.id, sale: sale.id, label: r.getInt('qty') + ' x ' + r.getString('name'), amount_minor: lt.comp, staff_name: (r.getString('comp_by') || '').split(' (')[0], approver: r.getString('approver'), reason: r.getString('comp_reason') });
    if (lt.line_discount > 0) {
      const d = util.jsonOf(r, 'discount', {}) || {};
      days.exception(c, { kind: 'discount', outlet: outlet.id, check: rec.id, sale: sale.id, label: (d.name || 'Discount') + ': ' + r.getString('name'), amount_minor: lt.line_discount, staff: d.staff || '', staff_name: d.by || '', approver: d.approver || '', reason: d.reason || '' });
    }
  }
  (util.jsonOf(rec, 'discounts', []) || []).forEach((d, i) => {
    const amt = ((totals.discounts || [])[i] || {}).amount_minor || 0;
    if (amt > 0) days.exception(c, { kind: 'discount', outlet: outlet.id, check: rec.id, sale: sale.id, label: (d.name || 'Discount') + ': check ' + rec.getInt('number'), amount_minor: amt, staff: d.staff || '', staff_name: d.by || '', approver: d.approver || '', reason: d.reason || '' });
  });
  L('lib_events').emit(c, 'check.closed', { check: C.summary(rec), sale: view(app, sale) });
  return sale;
}

/** Reverse a sale when its check is reopened (inside the transaction): a refund of kind reopen, no money moves. */
function reverse(c, sale, ap) {
  return writeRefund(c, sale, {
    kind: 'reopen',
    lines: [],
    amount_minor: sale.getInt('total_minor') + sale.getInt('rounding_minor'),
    tax_minor: sale.getInt('tax_minor'),
    tips_minor: sale.getInt('tips_minor'),
    tender: '',
    tender_kind: '',
    shift: '',
    reason: ap ? ap.reason.label : 'Reopened',
    approver: ap ? ap.approver.name : '',
  });
}

function writeRefund(c, sale, r) {
  const util = u();
  const app = c.app;
  const outletId = sale.getString('outlet');
  const training = sale.getBool('training');
  const number = util.nextNumber(app, (training ? 'training_refund:' : 'refund:') + outletId);
  const outlet = app.findRecordById('outlets', outletId);
  const who = L('lib_checks').actor(c);
  const body = {
    outlet: outletId,
    sale: sale.id,
    number: number,
    refund_no: (training ? 'TR-' : '') + 'RF-' + (outlet.getString('code') || 'R') + '-' + pad6(number),
    day: L('lib_days').current(app, outletId).getString('day'),
    kind: r.kind,
    lines: r.lines,
    amount_minor: r.amount_minor,
    tax_minor: r.tax_minor,
    tender: r.tender,
    reason: util.clip(r.reason || '', 160),
    staff: who.staff,
    approver: util.clip(r.approver || '', 120),
    at: util.nowIso(),
    training: training,
  };
  const prev = lastHash(app, 'refunds', outletId, training);
  const rec = util.newRecord(app, 'refunds');
  for (const k of Object.keys(body)) rec.set(k, body[k]);
  rec.set('tips_minor', r.tips_minor || 0);
  rec.set('tender_kind', r.tender_kind || '');
  rec.set('shift', r.shift || '');
  rec.set('staff_name', util.clip(who.name, 120));
  rec.set('device', c.deviceId || '');
  rec.set('prev_hash', prev);
  rec.set('hash', hashOf(prev, refundBody(body)));
  app.save(rec);
  sale.set('refunded_minor', sale.getInt('refunded_minor') + r.amount_minor);
  app.save(sale);
  return rec;
}

/* --------------------------------------------------------------- views */

function summary(s) {
  return {
    id: s.id,
    outlet: s.getString('outlet'),
    number: s.getInt('number'),
    receipt_no: s.getString('receipt_no'),
    check: s.getString('check'),
    day: s.getString('day'),
    mode: s.getString('mode'),
    currency: s.getString('currency'),
    total_minor: s.getInt('total_minor'),
    net_minor: s.getInt('net_minor'),
    tax_minor: s.getInt('tax_minor'),
    tips_minor: s.getInt('tips_minor'),
    rounding_minor: s.getInt('rounding_minor'),
    paid_minor: s.getInt('paid_minor'),
    refunded_minor: s.getInt('refunded_minor'),
    covers: s.getInt('covers'),
    table_label: s.getString('table_label'),
    staff_name: s.getString('staff_name'),
    training: s.getBool('training'),
    closed_at: s.getString('closed_at'),
    printed: s.getInt('printed'),
    tenders: (u().jsonOf(s, 'payments', []) || []).map((p) => p.tender_name || p.tender),
  };
}

function refundView(r) {
  return {
    id: r.id,
    sale: r.getString('sale'),
    number: r.getInt('number'),
    refund_no: r.getString('refund_no'),
    day: r.getString('day'),
    kind: r.getString('kind'),
    lines: u().jsonOf(r, 'lines', []) || [],
    amount_minor: r.getInt('amount_minor'),
    tax_minor: r.getInt('tax_minor'),
    tender: r.getString('tender'),
    tender_kind: r.getString('tender_kind'),
    reason: r.getString('reason'),
    staff_name: r.getString('staff_name'),
    approver: r.getString('approver'),
    at: r.getString('at'),
    training: r.getBool('training'),
    hash: r.getString('hash'),
    fiscal: u().jsonOf(r, 'fiscal', null),
  };
}

/** A sale with its snapshots and refunds. */
function view(app, s) {
  const util = u();
  const out = summary(s);
  out.totals = util.jsonOf(s, 'totals', {}) || {};
  out.lines = util.jsonOf(s, 'lines', []) || [];
  out.payments = util.jsonOf(s, 'payments', []) || [];
  out.tax = util.jsonOf(s, 'tax', []) || [];
  out.discount_minor = s.getInt('discount_minor');
  out.comp_minor = s.getInt('comp_minor');
  out.service_minor = s.getInt('service_minor');
  out.header = util.jsonOf(s, 'header', {}) || {};
  out.prev_hash = s.getString('prev_hash');
  out.hash = s.getString('hash');
  out.token = s.getString('token');
  out.receipt_email = s.getString('receipt_email');
  out.refunds = util.findMany(app, 'refunds', 'sale = {:s}', 'number', 0, { s: s.id }).map(refundView);
  out.refundable_minor = Math.max(0, s.getInt('total_minor') + s.getInt('rounding_minor') - s.getInt('refunded_minor'));
  // What the receipt prints for the law: TSE fields, a TSE failure, "Not a fiscal receipt", the e-invoice request (lib_fiscal).
  out.fiscal = L('lib_fiscal').receiptOf(app, s);
  return out;
}

function ref(ctx, id) {
  const util = u();
  const r = String(id || '').trim();
  if (r === '') throw util.fail(400, 'Give the sale id or receipt number.', 'missing_param', { param: 'sale' });
  let s = util.byId(ctx.app, 'sales', r);
  if (s === null) s = util.findOne(ctx.app, 'sales', 'receipt_no = {:n}', { n: r.toUpperCase() });
  if (s === null) throw util.fail(404, 'No sale ' + r + '. Run sales.list.', 'not_found', { param: 'sale' });
  L('lib_outlets').mustSee(ctx, s.getString('outlet'));
  return s;
}

/* ------------------------------------------------------------------ ops */

/** sales.get: one sale (by id or receipt number) with its lines, payments, taxes and refunds. */
function getOp(ctx, p) {
  return view(ctx.app, ref(ctx, u().req(p, 'sale')));
}

/** sales.list: the sales of an outlet (a day, a receipt number), newest first. */
function listOp(ctx, p) {
  const util = u();
  const outlet = L('lib_outlets').pick(ctx, util.str(p, 'outlet', ''));
  if (outlet === null) return { sales: [], total: 0 };
  const where = ['outlet = {:o}'];
  const sql = ['outlet = {:o}'];
  const bind = { o: outlet.id };
  const day = util.day(p, 'day', '');
  if (day !== '') {
    where.push('day = {:d}');
    sql.push('day = {:d}');
    bind.d = day;
  }
  const q = util.squash(util.str(p, 'q', ''));
  if (q !== '') {
    where.push("(receipt_no ~ {:q} || table_label ~ {:q} || staff_name ~ {:q})");
    sql.push("(receipt_no LIKE {:ql} ESCAPE '\\' OR table_label LIKE {:ql} ESCAPE '\\' OR staff_name LIKE {:ql} ESCAPE '\\')");
    bind.q = q;
    bind.ql = util.like(q);
  }
  const training = util.bool(p, 'training', null);
  if (training !== null && training !== undefined) {
    where.push('training = {:t}');
    sql.push('training = {:t}');
    bind.t = training;
  }
  const pg = util.page(p, 50, 500);
  const rows = util.findMany(ctx.app, 'sales', where.join(' && '), '-closed_at', pg.limit + pg.offset, bind).slice(pg.offset);
  return { sales: rows.map(summary), total: util.count(ctx.app, 'SELECT COUNT(*) AS n FROM sales WHERE ' + sql.join(' AND '), bind) };
}

/**
 * What every receipt adds to the sale: the outlet's locale and time zone (days, times and money
 * print as the guest reads them) and the loyalty lines (points this visit earned, the balance).
 */
function receiptExtras(app, s, v) {
  const o = u().byId(app, 'outlets', s.getString('outlet'));
  v.locale = o !== null ? L('lib_messaging').localeOf(app, o) : '';
  v.language = L('lib_i18n').outletLanguage(o);
  v.timezone = o !== null ? o.getString('timezone') : '';
  v.loyalty = L('lib_loyalty').receiptOf(app, s);
  return v;
}

/** sales.receipt: what a receipt prints (header, lines, taxes, payments, refunds, COPY and TRAINING marks, the e-receipt token, points). */
function receiptOp(ctx, p) {
  const s = ref(ctx, u().req(p, 'sale'));
  const v = receiptExtras(ctx.app, s, view(ctx.app, s));
  v.copy = s.getInt('printed') > 0;
  v.public_base_url = L('lib_settings').row(ctx.app).getString('public_base_url');
  return v;
}

/** sales.print: count a print of the receipt; every print after the first says COPY. */
function printOp(ctx, p) {
  const s = ref(ctx, u().req(p, 'sale'));
  const copy = s.getInt('printed') > 0;
  s.set('printed', s.getInt('printed') + 1);
  ctx.app.save(s);
  L('lib_audit').note(ctx, { collection: 'sales', record: s.id, outlet: s.getString('outlet'), summary: (copy ? 'Reprinted receipt ' : 'Printed receipt ') + s.getString('receipt_no') });
  const v = receiptExtras(ctx.app, s, view(ctx.app, s));
  v.copy = copy;
  return v;
}

/** Can this server send email (PocketBase mail settings with SMTP on)? */
function canEmail(app) {
  try {
    const st = app.settings();
    return st.smtp.enabled === true && String(st.smtp.host || '') !== '';
  } catch {
    return false;
  }
}

function esc(s) {
  return String(s === undefined || s === null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** sales.email: send the receipt to an email address (when the server's email is set up). */
function emailOp(ctx, p) {
  const util = u();
  const s = ref(ctx, util.req(p, 'sale'));
  const to = util.req(p, 'email').toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to) || to.length > 160) throw util.fail(400, 'That is not an email address.', 'invalid_param', { param: 'email' });
  if (!canEmail(ctx.app)) throw util.fail(409, 'Email is not set up on this server: print the receipt or show the QR code.', 'email_off');
  const v = receiptExtras(ctx.app, s, view(ctx.app, s));
  const words = L('lib_messaging');
  const cur = v.currency;
  // Money and the day in the outlet's locale, never an ISO date or a fixed symbol.
  const money = (minor) => words.moneyWords(minor, cur, v.locale);
  const at = v.closed_at !== '' && v.timezone !== '' ? util.localAt(v.timezone, Date.parse(String(v.closed_at).replace(' ', 'T'))) : null;
  const when = words.dayWords(at !== null ? at.day : v.day, v.locale) + (at !== null ? ' ' + words.timeWords(at.time, v.locale) : '');
  const rows = v.lines.map((l) => '<tr><td>' + l.qty + ' x ' + esc(l.name) + '</td><td style="text-align:right">' + esc(money(l.net)) + '</td></tr>').join('');
  const lo = v.loyalty;
  const html =
    '<div style="font-family:system-ui,sans-serif;max-width:420px">' +
    '<p><strong>' + esc(v.header.business || v.header.outlet) + '</strong><br>' + esc(v.header.address || '') + '</p>' +
    '<p>' + esc(v.receipt_no) + ' &middot; ' + esc(when) + '</p>' +
    '<table style="width:100%;border-collapse:collapse">' + rows + '</table>' +
    '<p style="text-align:right"><strong>' + esc(money(v.total_minor + v.rounding_minor)) + '</strong></p>' +
    (lo !== null ? '<p>' + esc(L('lib_i18n').t(v.language, 'receipt.points', { program: lo.program || L('lib_i18n').t(v.language, 'receipt.points_name'), earned: lo.earned, balance: lo.balance }, v.locale)) + '</p>' : '') +
    (v.header.footer || []).map((x) => '<p>' + esc(x) + '</p>').join('') +
    '</div>';
  const settings = ctx.app.settings();
  const msg = new MailerMessage({
    from: { address: settings.meta.senderAddress, name: settings.meta.senderName || v.header.business || 'Receipt' },
    to: [{ address: to }],
    subject: L('lib_i18n').t(v.language, 'receipt.email_subject', { number: v.receipt_no }),
    html: html,
  });
  ctx.app.newMailClient().send(msg);
  s.set('receipt_email', to);
  ctx.app.save(s);
  L('lib_audit').note(ctx, { collection: 'sales', record: s.id, outlet: s.getString('outlet'), summary: 'Emailed receipt ' + s.getString('receipt_no') });
  return { sent: true, sale: s.id };
}

/** sales.public: the e-receipt behind a receipt's QR code (no sign-in; by its token). */
function publicOp(ctx, p) {
  const util = u();
  const token = util.req(p, 'token');
  if (!/^[A-Za-z0-9]{10,40}$/.test(token)) throw util.fail(404, 'No such receipt.', 'not_found');
  const s = util.findOne(ctx.app, 'sales', 'token = {:t}', { t: token });
  if (s === null) throw util.fail(404, 'No such receipt.', 'not_found');
  const v = receiptExtras(ctx.app, s, view(ctx.app, s));
  return {
    receipt_no: v.receipt_no,
    day: v.day,
    closed_at: v.closed_at,
    currency: v.currency,
    header: v.header,
    lines: v.lines.map((l) => ({ name: l.name, qty: l.qty, mods: l.mods, net: l.net, comp: l.comp, discount: l.discount })),
    tax: v.tax,
    totals: { subtotal_minor: v.totals.subtotal_minor, discounts_minor: v.totals.discounts_minor, comps_minor: v.totals.comps_minor, service_minor: v.totals.service_minor, service_label: v.totals.service_label, tax_minor: v.tax_minor, tax_added_minor: v.totals.tax_added_minor, total_minor: v.total_minor },
    tax_minor: v.tax_minor,
    rounding_minor: v.rounding_minor,
    tips_minor: v.tips_minor,
    payments: v.payments.map((x) => ({ tender_name: x.tender_name, amount_minor: x.amount_minor, tip_minor: x.tip_minor, change_minor: x.change_minor })),
    refunded_minor: v.refunded_minor,
    training: v.training,
    locale: v.locale,
    language: v.language,
    timezone: v.timezone,
    loyalty: v.loyalty !== null ? { program: v.loyalty.program, earned: v.loyalty.earned, redeemed: v.loyalty.redeemed, balance: v.loyalty.balance } : null,
    fiscal: v.fiscal,
  };
}

/**
 * sales.refund: money back on a sale (approval refund): some lines (with
 * quantities) or everything left, to a tender (cash comes out of this
 * device's open drawer). Each line refunds its share of what was paid.
 */
function refundOp(ctx, p) {
  const util = u();
  const C = L('lib_checks');
  ctx.exceptions = [];
  let words = '';
  const out = L('lib_checks_ops').tx(ctx, (c) => {
    const s = ref(c, util.req(p, 'sale'));
    const left = s.getInt('total_minor') + s.getInt('rounding_minor') - s.getInt('refunded_minor');
    if (left <= 0) throw util.fail(409, 'Receipt ' + s.getString('receipt_no') + ' is refunded in full already.', 'refunded');
    const outlet = c.app.findRecordById('outlets', s.getString('outlet'));
    const pays = util.jsonOf(s, 'payments', []) || [];
    const tenders = (util.jsonOf(outlet, 'tenders', []) || []).filter((t) => t && t.active !== false);
    const tcode = util.str(p, 'tender', '') || (pays[0] ? pays[0].tender : 'cash');
    const t = tenders.filter((x) => x.code === tcode)[0];
    if (t === undefined) throw util.fail(400, 'Unknown tender ' + tcode + '.', 'invalid_param', { param: 'tender' });
    let shift = '';
    if (t.kind === 'cash') {
      const sh = L('lib_cash').shiftFor(c, outlet.id);
      if (sh === null) throw util.fail(409, 'Open the cash drawer (start a register shift) to give cash back.', 'no_shift');
      shift = sh.id;
    }
    const why = util.str(p, 'refund_reason', '');
    const reasonText = why !== '' ? reasonLabelOf(c.app, why) : '';
    const ap = c.ap.approval;
    const full = util.bool(p, 'full', false);
    const raw = util.list(p, 'lines') || [];
    let amount = 0;
    let tax = 0;
    const lines = [];
    if (full || raw.length === 0) {
      if (!full) throw util.fail(400, 'Give lines (with quantities) or full true.', 'missing_param', { param: 'lines' });
      amount = left;
      tax = s.getInt('refunded_minor') === 0 ? s.getInt('tax_minor') : Math.round((s.getInt('tax_minor') * left) / Math.max(1, s.getInt('total_minor') + s.getInt('rounding_minor')));
    } else {
      const sold = util.jsonOf(s, 'lines', []) || [];
      const done = {};
      for (const r of util.findMany(c.app, 'refunds', "sale = {:s} && kind = 'lines'", '', 0, { s: s.id })) {
        for (const x of util.jsonOf(r, 'lines', []) || []) {
          const k = x.key;
          if (done[k] === undefined) done[k] = { qty: 0, amount: 0, tax: 0 };
          done[k].qty += x.qty;
          done[k].amount += x.amount_minor;
          done[k].tax += x.tax_minor;
        }
      }
      raw.forEach((x, i) => {
        const key = String((x && x.key) || '');
        const qty = Number((x && x.qty) || 0);
        const sl = sold.filter((y) => y.key === key)[0];
        if (sl === undefined) throw util.fail(400, 'lines[' + i + '].key is not a line of this sale.', 'invalid_param', { param: 'lines' });
        const prev = done[key] || { qty: 0, amount: 0, tax: 0 };
        if (!Number.isInteger(qty) || qty < 1 || qty + prev.qty > sl.qty) throw util.fail(400, 'lines[' + i + ']: at most ' + (sl.qty - prev.qty) + ' of ' + sl.name + ' can be refunded.', 'invalid_param', { param: 'lines' });
        const paid = sl.net + sl.tax_added;
        const lineTax = sl.tax_included + sl.tax_added;
        const last = qty + prev.qty >= sl.qty;
        const a = last ? paid - prev.amount : Math.round((paid * qty) / sl.qty);
        const tx2 = last ? lineTax - prev.tax : Math.round((lineTax * qty) / sl.qty);
        lines.push({ key: key, name: sl.name, qty: qty, amount_minor: a, tax_minor: tx2 });
        amount += a;
        tax += tx2;
      });
      amount = Math.min(amount, left);
    }
    if (amount <= 0) throw util.fail(409, 'Nothing to refund.', 'nothing_to_refund');
    const reason = ap ? ap.reason.label : reasonText;
    const rf = writeRefund(c, s, { kind: full ? 'full' : 'lines', lines: lines, amount_minor: amount, tax_minor: tax, tips_minor: 0, tender: t.code, tender_kind: t.kind, shift: shift, reason: reason, approver: ap ? ap.approver.name : '' });
    L('lib_days').exception(c, { kind: 'refund', outlet: outlet.id, sale: s.id, check: s.getString('check'), label: 'Receipt ' + s.getString('receipt_no') + (full ? '' : ', ' + lines.map((l) => l.qty + ' x ' + l.name).join(', ')), amount_minor: amount, approver: ap ? ap.approver.name : '', reason: reason });
    // Which refunded lines go back to stock: the person's choice (the refund dialog), or null when not said (the stock settings decide).
    const back = util.list(p, 'back_to_stock');
    L('lib_events').emit(c, 'sale.refunded', { sale: summary(s), refund: refundView(rf), back_to_stock: back === undefined ? null : back.map((k) => String(k)) });
    words = 'Refunded ' + L('lib_money').format(amount, outlet.getString('currency')) + ' on receipt ' + s.getString('receipt_no') + ' to ' + (t.name || t.code);
    return { sale: s.id, refund: rf.id };
  });
  L('lib_days').afterExceptions(ctx.app, ctx.exceptions || []);
  const s = ctx.app.findRecordById('sales', out.sale);
  L('lib_audit').note(ctx, { collection: 'sales', record: s.id, outlet: s.getString('outlet'), summary: words });
  const v = view(ctx.app, s);
  v.refund = refundView(ctx.app.findRecordById('refunds', out.refund));
  return v;
}

function reasonLabelOf(app, code) {
  const r = L('lib_approve').reasonsOf(app, 'refund').filter((x) => x.code === code)[0];
  if (r === undefined) throw u().fail(400, 'Unknown refund reason ' + code + '.', 'invalid_param', { param: 'refund_reason' });
  return r.label;
}

/**
 * sales.verify: walk an outlet's sales and refunds in number order: every
 * number present once (gapless) and every hash matching its content and the
 * one before it.
 */
function verifyOp(ctx, p) {
  const util = u();
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const out = { outlet: outlet.id, ok: true, sales: 0, refunds: 0, problems: [] };
  for (const kind of [
    { table: 'sales', body: (r) => saleBody(rowOf(r, 'sales')) },
    { table: 'refunds', body: (r) => refundBody(rowOf(r, 'refunds')) },
  ]) {
    for (const training of [false, true]) {
      let prev = '';
      let expect = 1;
      let n = 0;
      for (const r of util.findMany(ctx.app, kind.table, 'outlet = {:o} && training = {:t}', 'number', 0, { o: outlet.id, t: training })) {
        n++;
        const num = r.getInt('number');
        if (num !== expect) out.problems.push({ table: kind.table, training: training, number: num, problem: 'gap: expected ' + expect });
        expect = num + 1;
        if (r.getString('prev_hash') !== prev) out.problems.push({ table: kind.table, training: training, number: num, problem: 'prev_hash does not match the sale before' });
        if (hashOf(r.getString('prev_hash'), kind.body(r)) !== r.getString('hash')) out.problems.push({ table: kind.table, training: training, number: num, problem: 'hash does not match the content' });
        prev = r.getString('hash');
      }
      if (!training) out[kind.table] = n;
    }
  }
  out.ok = out.problems.length === 0;
  out.problems = out.problems.slice(0, 50);
  return out;
}

function rowOf(r, table) {
  const util = u();
  if (table === 'sales') {
    return {
      outlet: r.getString('outlet'),
      number: r.getInt('number'),
      receipt_no: r.getString('receipt_no'),
      day: r.getString('day'),
      check: r.getString('check'),
      mode: r.getString('mode'),
      currency: r.getString('currency'),
      total_minor: r.getInt('total_minor'),
      net_minor: r.getInt('net_minor'),
      tax_minor: r.getInt('tax_minor'),
      discount_minor: r.getInt('discount_minor'),
      comp_minor: r.getInt('comp_minor'),
      service_minor: r.getInt('service_minor'),
      tips_minor: r.getInt('tips_minor'),
      rounding_minor: r.getInt('rounding_minor'),
      paid_minor: r.getInt('paid_minor'),
      training: r.getBool('training'),
      staff: r.getString('staff'),
      closed_at: isoOf(r.getString('closed_at')),
      lines: util.jsonOf(r, 'lines', []),
      payments: util.jsonOf(r, 'payments', []),
      tax: util.jsonOf(r, 'tax', []),
    };
  }
  return {
    outlet: r.getString('outlet'),
    sale: r.getString('sale'),
    number: r.getInt('number'),
    refund_no: r.getString('refund_no'),
    day: r.getString('day'),
    kind: r.getString('kind'),
    lines: util.jsonOf(r, 'lines', []),
    amount_minor: r.getInt('amount_minor'),
    tax_minor: r.getInt('tax_minor'),
    tender: r.getString('tender'),
    reason: r.getString('reason'),
    staff: r.getString('staff'),
    approver: r.getString('approver'),
    at: isoOf(r.getString('at')),
    training: r.getBool('training'),
  };
}

/** A stored PocketBase date ('2026-11-19 07:00:00.123Z') as the ISO text it was written from. */
function isoOf(v) {
  const s = String(v || '');
  if (s === '') return '';
  const ms = Date.parse(s.replace(' ', 'T'));
  return Number.isNaN(ms) ? s : new Date(ms).toISOString();
}

module.exports = {
  canonical: canonical,
  hashOf: hashOf,
  finalize: finalize,
  reverse: reverse,
  summary: summary,
  view: view,
  refundView: refundView,
  canEmail: canEmail,
  getOp: getOp,
  listOp: listOp,
  receiptOp: receiptOp,
  printOp: printOp,
  emailOp: emailOp,
  publicOp: publicOp,
  refundOp: refundOp,
  verifyOp: verifyOp,
};
