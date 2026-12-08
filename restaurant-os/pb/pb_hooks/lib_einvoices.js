/// <reference path="../pb_data/types.d.ts" />
/**
 * E-invoices of an outlet whose provider is an e-document service (MyInvois
 * in Malaysia; lib_fiscal_myinvois.js has the calls, the codes and the
 * provider's rules):
 *
 *   - a buyer asks for their own e-invoice from the receipt's QR code (the
 *     public page #/p/einvoice/<receipt token>): their TIN and id are checked
 *     with the tax office, the e-invoice is submitted at once and the page
 *     shows the validation link; allowed until the outlet's cut-off day of
 *     the next month and while the month's consolidated e-invoice is not
 *     submitted;
 *   - a single sale above the provider's limit gets its own e-invoice (a
 *     draft at the sale's close, submitted by a person);
 *   - the monthly consolidated e-invoice: the month's sales less those with
 *     their own e-invoice (and delivery-platform orders when the outlet
 *     leaves them out), less refunds made before it is submitted, in lines
 *     of consecutive receipt numbers; built by plain code, submitted by a
 *     person (PIN), due within the provider's days after month end;
 *   - a refund on a sale whose e-invoice is valid: within 72 hours of
 *     validation and in full, the e-invoice may be cancelled; otherwise a
 *     refund note (money back to the buyer) referencing it, submitted by a
 *     person;
 *   - statuses come from the tax office (the minute job polls submitted
 *     documents; nothing is marked valid before the tax office says so).
 *
 * Your AI agent reads e-invoices (buyer ids masked) and may build a month's
 * draft; submitting and cancelling are people only.
 */

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}
function P() {
  return L('lib_fiscal_myinvois');
}

const OPEN = ['draft', 'submitted', 'valid'];

/* ------------------------------------------------------------ helpers */

function pad6(n) {
  const s = String(n);
  return s.length >= 6 ? s : '000000'.slice(s.length) + s;
}

/** The outlet's MyInvois connection, or null when it has none. */
function connOf(app, outletId) {
  const rec = L('lib_fiscal').rowOf(app, outletId);
  if (rec === null || rec.getString('provider') !== 'myinvois' || rec.getString('status') !== 'connected') return null;
  return { rec: rec, c: L('lib_fiscal').connection(rec) };
}

function monthOf(day) {
  return String(day || '').slice(0, 7);
}

function nextMonth(month) {
  return u().addMonths(month + '-01', 1).slice(0, 7);
}

function lastDay(month) {
  return u().monthEnd(month + '-01');
}

function dueOf(month) {
  const n = nextMonth(month);
  const d = P().RULES.due_day;
  return n + '-' + (d < 10 ? '0' + d : String(d));
}

/** The last day (local) a buyer may ask for an e-invoice of a month's sale. */
function cutoffOf(cfg, month) {
  const d = Math.max(1, Math.min(28, Number(cfg.cutoff_day || 3)));
  return nextMonth(month) + '-' + (d < 10 ? '0' + d : String(d));
}

function localDay(app, outletId) {
  return L('lib_outlets').localTime(app, outletId).day;
}

function money(minor) {
  return L('lib_money').format(minor, P().RULES.currency);
}

/** The supplier party from the outlet's MyInvois settings. */
function supplierOf(cfg) {
  return {
    tin: cfg.tin || '',
    id_type: 'BRN',
    id_value: cfg.brn || '',
    sst: cfg.sst || 'NA',
    ttx: cfg.ttx || 'NA',
    msic: cfg.msic || '',
    activity: cfg.activity || '',
    name: cfg.name || '',
    phone: cfg.phone || '',
    email: cfg.email || '',
    address: { lines: [cfg.address1 || '', cfg.address2 || ''].filter((x) => x !== ''), city: cfg.city || '', postcode: cfg.postcode || '', state: cfg.state || '', country: 'MYS' },
  };
}

/** The consolidated buyer (LHDN: "General Public", TIN EI00000000010, the rest NA). */
function publicBuyer() {
  return { tin: P().RULES.general_public_tin, id_type: 'BRN', id_value: 'NA', sst: 'NA', ttx: 'NA', name: 'General Public', phone: 'NA', email: 'NA', address: { lines: ['NA'], city: '', postcode: '', state: '', country: '' }, general: true };
}

/**
 * A sale's amounts for an e-invoice, less the refunds made so far when
 * `net` (scaled over its parts): { excl, tax, incl, rounding, payable,
 * taxes: [{ category, rate_bp, base_minor, tax_minor }] }.
 */
function partsOf(sale, cfg, net) {
  const util = u();
  const taxType = cfg.tax_type || '02';
  const total = sale.getInt('total_minor');
  const tax = sale.getInt('tax_minor');
  const rounding = sale.getInt('rounding_minor');
  const taxes = [];
  let based = 0;
  for (const x of util.jsonOf(sale, 'tax', []) || []) {
    if (Number(x.tax_minor || 0) === 0 && Number(x.rate_bp || 0) === 0) continue;
    taxes.push({ category: taxType, rate_bp: Number(x.rate_bp || 0), base_minor: Number(x.base_minor || 0), tax_minor: Number(x.tax_minor || 0) });
    based += Number(x.base_minor || 0);
  }
  const untaxed = total - tax - based;
  if (untaxed !== 0 || taxes.length === 0) taxes.push({ category: '06', rate_bp: 0, base_minor: untaxed, tax_minor: 0 });
  let out = { excl: total - tax, tax: tax, incl: total, rounding: rounding, payable: total + rounding, taxes: taxes };
  const refunded = net ? sale.getInt('refunded_minor') : 0;
  if (refunded > 0) {
    const whole = total + rounding;
    const left = Math.max(0, whole - refunded);
    const f = whole === 0 ? 0 : left / whole;
    const t2 = out.taxes.map((x) => Object.assign({}, x, { base_minor: Math.round(x.base_minor * f), tax_minor: Math.round(x.tax_minor * f) }));
    const tax2 = t2.reduce((a, x) => a + x.tax_minor, 0);
    const excl2 = t2.reduce((a, x) => a + x.base_minor, 0);
    const round2 = Math.round(rounding * f);
    const incl2 = left - round2;
    // Keep the parts adding up: the difference goes to the largest base.
    const diff = incl2 - tax2 - excl2;
    if (diff !== 0 && t2.length > 0) {
      let k = 0;
      t2.forEach((x, i) => {
        if (Math.abs(x.base_minor) > Math.abs(t2[k].base_minor)) k = i;
      });
      t2[k].base_minor += diff;
    }
    out = { excl: incl2 - tax2, tax: tax2, incl: incl2, rounding: round2, payable: left, taxes: t2 };
  }
  return out;
}

function addTaxes(into, list) {
  for (const x of list) {
    const key = x.category + ':' + x.rate_bp;
    const have = into.filter((y) => y.category + ':' + y.rate_bp === key)[0];
    if (have) {
      have.base_minor += x.base_minor;
      have.tax_minor += x.tax_minor;
    } else into.push(Object.assign({}, x));
  }
  return into;
}

/* ------------------------------------------------------------ records */

function newDoc(app, outlet, fields) {
  const util = u();
  const e = util.newRecord(app, 'einvoices');
  const n = util.nextNumber(app, 'einvoice:' + outlet.id);
  e.set('outlet', outlet.id);
  e.set('number', n);
  e.set('code', (outlet.getString('code') || 'R') + '-' + (fields.kind === 'refund_note' ? 'RN' : 'EI') + '-' + pad6(n));
  e.set('status', 'draft');
  e.set('errors', []);
  for (const k of Object.keys(fields)) e.set(k, fields[k]);
  app.save(e);
  return e;
}

/** The individual e-invoice of a sale that still counts (draft, submitted or valid), or null. */
function ownOf(app, saleId) {
  const list = u().findMany(app, 'einvoices', "sale = {:s} && kind = 'invoice' && (status = 'draft' || status = 'submitted' || status = 'valid')", '-created', 1, { s: saleId });
  return list.length > 0 ? list[0] : null;
}

/** The consolidated e-invoice of a month (newest that still counts), or null. */
function monthDoc(app, outletId, month) {
  const list = u().findMany(app, 'einvoices', "outlet = {:o} && kind = 'consolidated' && month = {:m} && (status = 'draft' || status = 'submitted' || status = 'valid')", '-created', 1, { o: outletId, m: month });
  return list.length > 0 ? list[0] : null;
}

/** The valid e-invoice a sale is in (its own, or the month's consolidated), or null. */
function coverOf(app, sale) {
  const own = u().findMany(app, 'einvoices', "sale = {:s} && kind = 'invoice' && status = 'valid'", '-created', 1, { s: sale.id });
  if (own.length > 0) return own[0];
  const rows = u().rows(app, "SELECT id FROM einvoices WHERE outlet = {:o} AND kind = 'consolidated' AND status = 'valid' AND sales LIKE {:q} LIMIT 1", { id: '' }, { o: sale.getString('outlet'), q: '%"' + sale.id + '"%' });
  return rows.length > 0 ? app.findRecordById('einvoices', rows[0].id) : null;
}

/* ------------------------------------------------- events (in the tx) */

/** check.closed: a single sale above the provider's limit gets its own e-invoice draft. */
function onSale(app, sale) {
  if (sale.getBool('training')) return;
  if (sale.getInt('total_minor') + sale.getInt('rounding_minor') <= P().RULES.single_limit_minor) return;
  if (connOf(app, sale.getString('outlet')) === null || ownOf(app, sale.id) !== null) return;
  const outlet = app.findRecordById('outlets', sale.getString('outlet'));
  const p = partsOf(sale, connOf(app, sale.getString('outlet')).c.config, false);
  newDoc(app, outlet, { kind: 'invoice', reason: 'over_limit', sale: sale.id, month: monthOf(sale.getString('day')), buyer: {}, sales: [sale.id], totals: { excl_minor: p.excl, tax_minor: p.tax, incl_minor: p.incl, rounding_minor: p.rounding, payable_minor: p.payable } });
}

/**
 * A refund (or a reopen's reversal) on a sale whose e-invoice is valid:
 * in full and within the cancel window of its own e-invoice, cancelling is
 * offered; otherwise a refund note draft referencing it. A sale not yet in
 * a valid e-invoice needs nothing: the month's consolidated nets it.
 */
function onRefund(app, saleId, rf) {
  const util = u();
  const sale = util.byId(app, 'sales', saleId);
  if (sale === null || rf === null || rf === undefined || sale.getBool('training')) return;
  const cn = connOf(app, sale.getString('outlet'));
  if (cn === null) return;
  const cover = coverOf(app, sale);
  if (cover === null) return;
  const hours = (Date.now() - Date.parse(cover.getString('validated_at').replace(' ', 'T'))) / 3600000;
  const full = sale.getInt('refunded_minor') >= sale.getInt('total_minor') + sale.getInt('rounding_minor');
  if (cover.getString('kind') === 'invoice' && full && hours < P().RULES.cancel_hours) {
    cover.set('cancel_suggested', true);
    app.save(cover);
    return;
  }
  noteFor(app, cover, sale, rf);
}

function noteFor(app, cover, sale, rf) {
  const util = u();
  if (util.findOne(app, 'einvoices', "kind = 'refund_note' && refund = {:r}", { r: rf.id }) !== null) return null;
  const outlet = app.findRecordById('outlets', sale.getString('outlet'));
  return newDoc(app, outlet, {
    kind: 'refund_note',
    reason: 'refund',
    sale: sale.id,
    refund: rf.id,
    month: monthOf(rf.getString('day')),
    original: cover.id,
    buyer: util.jsonOf(cover, 'buyer', {}) || {},
    sales: [sale.id],
    totals: { payable_minor: rf.getInt('amount_minor'), tax_minor: rf.getInt('tax_minor') },
  });
}

/* ------------------------------------------------- the monthly draft */

function monthSales(app, outletId, month) {
  return u().findMany(app, 'sales', 'outlet = {:o} && training = false && day >= {:a} && day <= {:b}', 'number', 0, { o: outletId, a: month + '-01', b: lastDay(month) });
}

/**
 * What the month's consolidated e-invoice holds: { sales, lines, taxes,
 * totals, excluded: [{ sale, receipt_no, why }] }. Lines are runs of
 * consecutive included receipts (an excluded one breaks a run).
 */
function plan(app, outletId, month, cfg) {
  const util = u();
  const lines = [];
  const taxes = [];
  const excluded = [];
  const ids = [];
  const totals = { excl_minor: 0, tax_minor: 0, incl_minor: 0, rounding_minor: 0, payable_minor: 0, receipts: 0 };
  let run = null;
  const close = () => {
    if (run === null) return;
    lines.push({ description: run.first === run.last ? 'Receipt ' + run.first : 'Receipts ' + run.first + ' to ' + run.last, qty: 1, unit_minor: run.excl, subtotal_minor: run.excl, taxes: run.taxes, classification: '004', receipts: run.n });
    run = null;
  };
  const own = {};
  for (const r of util.rows(app, "SELECT sale FROM einvoices WHERE outlet = {:o} AND kind = 'invoice' AND status IN ('draft', 'submitted', 'valid') AND sale != ''", { sale: '' }, { o: outletId })) own[r.sale] = true;
  for (const s of monthSales(app, outletId, month)) {
    const no = s.getString('receipt_no');
    let why = '';
    if (s.getInt('total_minor') + s.getInt('rounding_minor') > P().RULES.single_limit_minor) why = 'over_limit';
    else if (own[s.id]) why = 'own';
    else if (cfg.delivery === 'exclude' && s.getString('source') === 'channel') why = 'delivery';
    else if (s.getInt('total_minor') + s.getInt('rounding_minor') - s.getInt('refunded_minor') <= 0 && s.getInt('refunded_minor') > 0) why = 'refunded';
    if (why !== '') {
      excluded.push({ sale: s.id, receipt_no: no, why: why, total_minor: s.getInt('total_minor') + s.getInt('rounding_minor') });
      close();
      continue;
    }
    const p = partsOf(s, cfg, true);
    if (run === null) run = { first: no, last: no, excl: 0, taxes: [], n: 0 };
    run.last = no;
    run.excl += p.excl;
    run.n++;
    addTaxes(run.taxes, p.taxes);
    addTaxes(taxes, p.taxes);
    totals.excl_minor += p.excl;
    totals.tax_minor += p.tax;
    totals.incl_minor += p.incl;
    totals.rounding_minor += p.rounding;
    totals.payable_minor += p.payable;
    totals.receipts++;
    ids.push(s.id);
  }
  close();
  return { sales: ids, lines: lines, taxes: taxes, totals: totals, excluded: excluded };
}

/** Build (or rebuild) the month's consolidated draft; a submitted or valid one stays as it is. */
function ensureMonth(app, outletId, month) {
  const cn = connOf(app, outletId);
  if (cn === null) throw u().fail(409, 'This outlet has no e-invoice provider connected.', 'not_connected');
  let e = monthDoc(app, outletId, month);
  if (e !== null && e.getString('status') !== 'draft') return e;
  const pl = plan(app, outletId, month, cn.c.config);
  if (e === null) {
    if (pl.sales.length === 0) return null;
    e = newDoc(app, app.findRecordById('outlets', outletId), { kind: 'consolidated', reason: 'month', month: month, due: dueOf(month), buyer: publicBuyer() });
  }
  e.set('sales', pl.sales);
  e.set('lines', pl.lines);
  e.set('totals', Object.assign({}, pl.totals, { taxes: pl.taxes, excluded: pl.excluded }));
  app.save(e);
  return e;
}

/* ---------------------------------------------------------- documents */

function saleLines(sale, cfg) {
  const util = u();
  const taxType = cfg.tax_type || '02';
  const rates = (util.jsonOf(sale, 'tax', []) || []).filter((x) => Number(x.rate_bp || 0) > 0);
  const lines = [];
  for (const l of util.jsonOf(sale, 'lines', []) || []) {
    const excl = Number(l.net || 0) - Number(l.tax_included || 0);
    const tax = Number(l.tax_included || 0) + Number(l.tax_added || 0);
    let rate = 0;
    if (tax !== 0 && excl !== 0 && rates.length > 0) {
      const eff = (tax * 10000) / excl;
      rate = rates.reduce((best, x) => (Math.abs(x.rate_bp - eff) < Math.abs(best - eff) ? x.rate_bp : best), rates[0].rate_bp);
    }
    const mods = (l.mods || []).map((m) => m.name).filter((x) => x);
    lines.push({ description: l.name + (mods.length > 0 ? ' (' + mods.join(', ') + ')' : ''), qty: Number(l.qty || 1), unit_minor: Math.round(excl / Math.max(1, Number(l.qty || 1))), subtotal_minor: excl, taxes: [{ category: tax !== 0 ? taxType : '06', rate_bp: tax !== 0 ? rate : 0, base_minor: excl, tax_minor: tax }], classification: '022' });
  }
  const totals = util.jsonOf(sale, 'totals', {}) || {};
  const svc = Number(totals.service_minor || 0);
  if (svc > 0) {
    const st = Number(totals.service_tax_minor || 0);
    lines.push({ description: totals.service_label || 'Service charge', qty: 1, unit_minor: svc, subtotal_minor: svc, taxes: [{ category: st !== 0 ? taxType : '06', rate_bp: 0, base_minor: svc, tax_minor: st }], classification: '022' });
  }
  return lines;
}

/** The document spec of an e-invoice record, built now (the issue time is the submission's). */
function specOf(app, e, cn, outlet) {
  const util = u();
  const cfg = cn.c.config;
  const kind = e.getString('kind');
  const at = new Date().toISOString();
  const supplier = supplierOf(cfg);
  if (kind === 'consolidated') {
    const totals = util.jsonOf(e, 'totals', {}) || {};
    const month = e.getString('month');
    return { type: '01', code: e.getString('code'), at: at, supplier: supplier, buyer: publicBuyer(), lines: util.jsonOf(e, 'lines', []) || [], taxes: totals.taxes || [], totals: { excl_minor: totals.excl_minor, incl_minor: totals.incl_minor, rounding_minor: totals.rounding_minor, payable_minor: totals.payable_minor }, period: { from: month + '-01', to: lastDay(month) } };
  }
  const sale = app.findRecordById('sales', e.getString('sale'));
  const buyerRaw = util.jsonOf(e, 'buyer', {}) || {};
  const buyer = buyerRaw.tin ? buyerRaw : publicBuyer();
  if (kind === 'invoice') {
    const p = partsOf(sale, cfg, false);
    const lines = saleLines(sale, cfg);
    const sum = lines.reduce((a, l) => a + l.subtotal_minor, 0);
    if (sum !== p.excl && lines.length > 0) {
      lines[lines.length - 1].subtotal_minor += p.excl - sum;
      lines[lines.length - 1].taxes[0].base_minor += p.excl - sum;
    }
    return { type: '01', code: e.getString('code'), at: at, supplier: supplier, buyer: buyer, lines: lines, taxes: p.taxes, totals: { excl_minor: p.excl, incl_minor: p.incl, rounding_minor: p.rounding, payable_minor: p.payable } };
  }
  const rf = app.findRecordById('refunds', e.getString('refund'));
  const orig = app.findRecordById('einvoices', e.getString('original'));
  const amount = rf.getInt('amount_minor');
  const tax = rf.getInt('tax_minor');
  const rate = (util.jsonOf(sale, 'tax', []) || []).filter((x) => Number(x.rate_bp || 0) > 0)[0];
  const cat = tax !== 0 ? cfg.tax_type || '02' : '06';
  const taxes = [{ category: cat, rate_bp: tax !== 0 && rate ? Number(rate.rate_bp) : 0, base_minor: amount - tax, tax_minor: tax }];
  return {
    type: '04',
    code: e.getString('code'),
    at: at,
    supplier: supplier,
    buyer: orig.getString('kind') === 'consolidated' ? publicBuyer() : buyer,
    lines: [{ description: 'Refund ' + rf.getString('refund_no') + ' of receipt ' + sale.getString('receipt_no'), qty: 1, unit_minor: amount - tax, subtotal_minor: amount - tax, taxes: taxes, classification: orig.getString('kind') === 'consolidated' ? '004' : '022' }],
    taxes: taxes,
    totals: { excl_minor: amount - tax, incl_minor: amount, rounding_minor: 0, payable_minor: amount },
    original: { code: orig.getString('code'), uuid: orig.getString('uuid') },
  };
}

/** What a submission or a poll says, onto the record. */
function applyStatus(app, e, d, cn) {
  const util = u();
  const st = String(d.status || '').toLowerCase();
  if (st === 'valid') {
    e.set('status', 'valid');
    e.set('long_id', d.long_id || e.getString('long_id'));
    e.set('validated_at', d.validated_at && d.validated_at !== '' ? d.validated_at : util.nowIso());
  } else if (st === 'invalid') {
    e.set('status', 'invalid');
    const det = P().details(app, cn.c.env, cn.c.secrets, cn.c.config, e.getString('uuid'));
    if (det.ok) e.set('errors', det.errors);
  } else if (st === 'cancelled') {
    e.set('status', 'cancelled');
    if (e.getString('cancelled_at') === '') e.set('cancelled_at', util.nowIso());
  }
  e.set('polled_at', util.nowIso());
  app.save(e);
  if (e.getString('status') === 'valid' && e.getString('kind') === 'invoice') {
    // Refunds made on the sale before its e-invoice was valid now need their notes.
    const sale = util.byId(app, 'sales', e.getString('sale'));
    if (sale !== null) for (const rf of util.findMany(app, 'refunds', 'sale = {:s}', 'number', 0, { s: sale.id })) noteFor(app, e, sale, rf);
  }
}

/** Ask the tax office about a submitted document now. */
function poll(app, e) {
  const cn = connOf(app, e.getString('outlet'));
  if (cn === null || e.getString('status') !== 'submitted' || e.getString('submission_uid') === '') return e;
  const r = P().submission(app, cn.c.env, cn.c.secrets, cn.c.config, e.getString('submission_uid'));
  if (!r.ok) {
    e.set('polled_at', u().nowIso());
    app.save(e);
    return e;
  }
  const d = r.docs.filter((x) => x.uuid === e.getString('uuid') || x.code === e.getString('code'))[0];
  if (d) applyStatus(app, e, d, cn);
  return app.findRecordById('einvoices', e.id);
}

/**
 * Submit one e-invoice record now (people: einvoices.submit; a buyer's
 * request: the public page). Answers the record (submitted, valid, invalid)
 * or throws why not.
 */
function submitDoc(app, e, who) {
  const util = u();
  const cn = connOf(app, e.getString('outlet'));
  if (cn === null) throw util.fail(409, 'This outlet has no e-invoice provider connected.', 'not_connected');
  if (e.getString('status') !== 'draft' && e.getString('status') !== 'invalid') throw util.fail(409, 'E-invoice ' + e.getString('code') + ' is ' + e.getString('status') + '.', 'not_draft');
  if (e.getString('kind') === 'refund_note') {
    const orig = util.byId(app, 'einvoices', e.getString('original'));
    if (orig === null || orig.getString('status') !== 'valid') throw util.fail(409, 'The e-invoice this note refers to is not valid yet.', 'original_not_valid');
  }
  if (e.getString('kind') === 'consolidated') {
    e = ensureMonth(app, e.getString('outlet'), e.getString('month')) || e;
    if ((util.jsonOf(e, 'sales', []) || []).length === 0) throw util.fail(409, 'No sales left for this month.', 'nothing');
  }
  const outlet = app.findRecordById('outlets', e.getString('outlet'));
  const spec = specOf(app, e, cn, outlet);
  const doc = P().build(spec);
  const text = JSON.stringify(doc);
  // Each submission is its own document: a new internal code after an invalid one.
  const r = P().submit(app, cn.c.env, cn.c.secrets, cn.c.config, [{ code: spec.code, text: text }]);
  e.set('document', doc);
  e.set('document_hash', $security.sha256(text));
  e.set('env', cn.c.env);
  e.set('totals', Object.assign({}, util.jsonOf(e, 'totals', {}) || {}, { excl_minor: spec.totals.excl_minor, incl_minor: spec.totals.incl_minor, rounding_minor: spec.totals.rounding_minor, payable_minor: spec.totals.payable_minor, tax_minor: spec.totals.incl_minor - spec.totals.excl_minor, taxes: spec.taxes }));
  if (!r.ok) {
    e.set('errors', [{ step: 'submit', code: r.duplicate ? 'duplicate' : r.offline ? 'offline' : 'refused', message: util.clip(r.error, 400) }]);
    e.set('note', r.offline ? 'retry' : '');
    app.save(e);
    throw util.fail(r.offline ? 503 : 409, r.error || 'MyInvois refused the submission.', r.offline ? 'provider_offline' : 'provider_refused', { einvoice: e.id });
  }
  const acc = r.accepted.filter((x) => x.code === spec.code)[0] || r.accepted[0];
  if (!acc) {
    const rej = r.rejected[0];
    e.set('status', 'invalid');
    e.set('errors', [{ step: 'submit', code: 'rejected', message: util.clip(rej && rej.error ? JSON.stringify(rej.error) : 'Rejected.', 400) }]);
    e.set('submission_uid', r.uid);
    e.set('submitted_at', util.nowIso());
    e.set('submitted_by', util.clip(who || '', 120));
    app.save(e);
    return e;
  }
  e.set('status', 'submitted');
  e.set('uuid', acc.uuid);
  e.set('submission_uid', r.uid);
  e.set('submitted_at', util.nowIso());
  e.set('submitted_by', util.clip(who || '', 120));
  e.set('errors', []);
  e.set('note', '');
  app.save(e);
  // The tax office validates within seconds: ask twice before answering.
  for (let i = 0; i < 2; i++) {
    sleep(800);
    e = poll(app, app.findRecordById('einvoices', e.id));
    if (e.getString('status') !== 'submitted') break;
  }
  return e;
}

/* --------------------------------------------------------------- views */

function maskId(v, agent) {
  return agent ? L('lib_seal').mask(v, 'last4') : v;
}

function view(app, e, agent) {
  const util = u();
  const buyer = util.jsonOf(e, 'buyer', {}) || {};
  const env = e.getString('env');
  return {
    id: e.id,
    outlet: e.getString('outlet'),
    kind: e.getString('kind'),
    reason: e.getString('reason'),
    status: e.getString('status'),
    code: e.getString('code'),
    month: e.getString('month'),
    sale: e.getString('sale'),
    refund: e.getString('refund'),
    original: e.getString('original'),
    receipt_no: e.getString('sale') !== '' ? (util.byId(app, 'sales', e.getString('sale')) || { getString: () => '' }).getString('receipt_no') : '',
    buyer: buyer.tin ? { name: buyer.name || '', tin: buyer.tin, id_type: buyer.id_type || '', id_value: maskId(buyer.id_value || '', agent), email: buyer.email || '', general: buyer.general === true } : null,
    totals: util.jsonOf(e, 'totals', {}) || {},
    receipts: (util.jsonOf(e, 'sales', []) || []).length,
    lines: e.getString('kind') === 'consolidated' ? (util.jsonOf(e, 'lines', []) || []).map((l) => ({ description: l.description, subtotal_minor: l.subtotal_minor, receipts: l.receipts || 1 })) : [],
    uuid: e.getString('uuid'),
    submission_uid: e.getString('submission_uid'),
    link: e.getString('status') === 'valid' ? P().link(env, e.getString('uuid'), e.getString('long_id')) : '',
    env: env,
    submitted_at: e.getString('submitted_at'),
    submitted_by: e.getString('submitted_by'),
    validated_at: e.getString('validated_at'),
    cancel_until: e.getString('validated_at') !== '' ? new Date(Date.parse(e.getString('validated_at').replace(' ', 'T')) + P().RULES.cancel_hours * 3600000).toISOString() : '',
    can_cancel: e.getString('status') === 'valid' && Date.now() - Date.parse(e.getString('validated_at').replace(' ', 'T')) < P().RULES.cancel_hours * 3600000,
    cancel_suggested: e.getBool('cancel_suggested'),
    cancelled_at: e.getString('cancelled_at'),
    cancel_reason: e.getString('cancel_reason'),
    errors: util.jsonOf(e, 'errors', []) || [],
    due: e.getString('due'),
    created: e.getString('created'),
  };
}

/** What a receipt says about e-invoices (lib_fiscal.receiptOf): the request path, and the buyer's own e-invoice once asked. */
function receiptLine(app, sale) {
  const own = u().findMany(app, 'einvoices', "sale = {:s} && kind = 'invoice' && reason = 'requested'", '-created', 1, { s: sale.id });
  const e = own.length > 0 ? own[0] : null;
  return {
    path: '#/p/einvoice/' + sale.getString('token'),
    base: L('lib_settings').row(app).getString('public_base_url'),
    status: e !== null ? e.getString('status') : '',
    link: e !== null && e.getString('status') === 'valid' ? P().link(e.getString('env'), e.getString('uuid'), e.getString('long_id')) : '',
  };
}

/* ----------------------------------------------------------------- ops */

function refOf(ctx, p) {
  const util = u();
  const e = util.byId(ctx.app, 'einvoices', util.req(p, 'einvoice'));
  if (e === null) throw util.fail(404, 'No such e-invoice. Run einvoices.list.', 'not_found', { param: 'einvoice' });
  L('lib_outlets').mustSee(ctx, e.getString('outlet'));
  return e;
}

/** einvoices.list: the outlet's e-invoices by month, the month's draft as it would be now, and what needs a person. */
function listOp(ctx, p) {
  const util = u();
  const outlet = L('lib_outlets').pick(ctx, util.str(p, 'outlet', ''));
  if (outlet === null) return { connected: false, months: [], documents: [] };
  const cn = connOf(ctx.app, outlet.id);
  const today = localDay(ctx.app, outlet.id);
  const month = util.str(p, 'month', '') || monthOf(today);
  if (!/^\d{4}-\d{2}$/.test(month)) throw util.fail(400, 'month is YYYY-MM.', 'invalid_param', { param: 'month' });
  const docs = util.findMany(ctx.app, 'einvoices', 'outlet = {:o} && (month = {:m} || status = \'draft\' || status = \'invalid\' || cancel_suggested = true)', '-created', 200, { o: outlet.id, m: month }).map((e) => view(ctx.app, e, ctx.isAgent));
  const out = {
    outlet: outlet.id,
    connected: cn !== null,
    env: cn !== null ? cn.c.env : '',
    currency: outlet.getString('currency'),
    today: today,
    month: month,
    documents: docs,
    months: [],
  };
  if (cn !== null) {
    const cfg = cn.c.config;
    // This month and the two before: the consolidated e-invoice as it stands, or what it would hold now.
    for (let i = 0; i < 3; i++) {
      const m = util.addMonths(month + '-01', -i).slice(0, 7);
      const doc = monthDoc(ctx.app, outlet.id, m);
      const pl = doc !== null && doc.getString('status') !== 'draft' ? null : plan(ctx.app, outlet.id, m, cfg);
      out.months.push({
        month: m,
        closed: today > lastDay(m),
        cutoff: cutoffOf(cfg, m),
        due: dueOf(m),
        overdue: doc === null || doc.getString('status') === 'draft' ? today > dueOf(m) && pl !== null && pl.sales.length > 0 : false,
        document: doc !== null ? view(ctx.app, doc, ctx.isAgent) : null,
        plan: pl !== null ? { receipts: pl.totals.receipts, totals: pl.totals, taxes: pl.taxes, excluded: pl.excluded.length, excluded_list: pl.excluded.slice(0, 50), lines: pl.lines.length } : null,
      });
    }
    out.requests = util.count(ctx.app, "SELECT COUNT(*) AS n FROM einvoices WHERE outlet = {:o} AND reason = 'requested' AND month = {:m}", { o: outlet.id, m: month });
  }
  return out;
}

/** einvoices.get: one e-invoice with its lines, buyer (ids masked for your AI agent) and errors. */
function getOp(ctx, p) {
  const e = refOf(ctx, p);
  const v = view(ctx.app, e, ctx.isAgent);
  if (e.getString('kind') !== 'consolidated') v.document_lines = ((u().jsonOf(e, 'document', {}) || {}).Invoice || [{}])[0].InvoiceLine ? ((u().jsonOf(e, 'document', {}) || {}).Invoice[0].InvoiceLine || []).length : 0;
  return v;
}

/** einvoices.prepare: build or rebuild a month's consolidated draft now (nothing is submitted). */
function prepareOp(ctx, p) {
  const util = u();
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const month = util.str(p, 'month', '') || monthOf(util.addMonths(localDay(ctx.app, outlet.id).slice(0, 7) + '-01', -1));
  if (!/^\d{4}-\d{2}$/.test(month)) throw util.fail(400, 'month is YYYY-MM.', 'invalid_param', { param: 'month' });
  const e = ensureMonth(ctx.app, outlet.id, month);
  if (e === null) return { month: month, document: null, receipts: 0 };
  L('lib_audit').note(ctx, { collection: 'einvoices', record: e.id, outlet: outlet.id, summary: 'Prepared the consolidated e-invoice of ' + month + ' (' + (util.jsonOf(e, 'sales', []) || []).length + ' receipts)' });
  return { month: month, document: view(ctx.app, e, ctx.isAgent), receipts: (util.jsonOf(e, 'sales', []) || []).length };
}

/** einvoices.submit (people, PIN): submit a draft (a consolidated month, a sale's own e-invoice, a refund note). */
function submitOp(ctx, p) {
  const util = u();
  const e0 = refOf(ctx, p);
  const e = submitDoc(ctx.app, e0, ctx.name || '');
  const t = util.jsonOf(e, 'totals', {}) || {};
  L('lib_audit').note(ctx, { collection: 'einvoices', record: e.id, outlet: e.getString('outlet'), summary: 'Submitted e-invoice ' + e.getString('code') + ' (' + money(t.payable_minor || 0) + '): ' + e.getString('status') });
  return view(ctx.app, e, false);
}

/** einvoices.cancel (people, PIN): cancel a valid e-invoice within 72 hours of its validation. */
function cancelOp(ctx, p) {
  const util = u();
  const e = refOf(ctx, p);
  const reason = util.text(p, 'reason', 300, '');
  if (reason === '') throw util.fail(400, 'Give the reason the tax office records.', 'missing_param', { param: 'reason' });
  if (e.getString('status') !== 'valid') throw util.fail(409, 'Only a valid e-invoice is cancelled.', 'not_valid');
  const hours = (Date.now() - Date.parse(e.getString('validated_at').replace(' ', 'T'))) / 3600000;
  if (hours >= P().RULES.cancel_hours) throw util.fail(409, 'More than 72 hours since it was validated: issue a refund note instead.', 'cancel_window_over');
  const cn = connOf(ctx.app, e.getString('outlet'));
  if (cn === null) throw util.fail(409, 'This outlet has no e-invoice provider connected.', 'not_connected');
  const r = P().cancel(ctx.app, cn.c.env, cn.c.secrets, cn.c.config, e.getString('uuid'), reason);
  if (!r.ok) throw util.fail(r.offline ? 503 : 409, r.error || 'MyInvois refused the cancellation.', r.code === 'OperationPeriodOver' ? 'cancel_window_over' : r.offline ? 'provider_offline' : 'provider_refused');
  e.set('status', 'cancelled');
  e.set('cancel_reason', reason);
  e.set('cancelled_at', util.nowIso());
  e.set('cancelled_by', util.clip(ctx.name || '', 120));
  e.set('cancel_suggested', false);
  ctx.app.save(e);
  L('lib_audit').note(ctx, { collection: 'einvoices', record: e.id, outlet: e.getString('outlet'), summary: 'Cancelled e-invoice ' + e.getString('code') + ': ' + reason });
  return view(ctx.app, e, false);
}

/** einvoices.refresh: ask the tax office for the status of the outlet's submitted e-invoices now. */
function refreshOp(ctx, p) {
  const util = u();
  const outlet = L('lib_outlets').outletOf(ctx, p);
  const list = util.findMany(ctx.app, 'einvoices', "outlet = {:o} && status = 'submitted'", 'submitted_at', 30, { o: outlet.id });
  const out = list.map((e) => view(ctx.app, poll(ctx.app, e), ctx.isAgent));
  return { checked: out.length, documents: out };
}

/* ------------------------------------------------------- the buyer page */

function saleByToken(app, token) {
  const util = u();
  if (!/^[A-Za-z0-9]{10,40}$/.test(String(token || ''))) throw util.fail(404, 'No such receipt.', 'not_found');
  const s = util.findOne(app, 'sales', 'token = {:t}', { t: token });
  if (s === null) throw util.fail(404, 'No such receipt.', 'not_found');
  return s;
}

/** Can the buyer of this sale ask for their own e-invoice now? { state: open|done|consolidated|cutoff|refunded|not_available, e } */
function requestState(app, sale) {
  const util = u();
  const cn = connOf(app, sale.getString('outlet'));
  if (cn === null || sale.getBool('training')) return { state: 'not_available' };
  const own = util.findMany(app, 'einvoices', "sale = {:s} && kind = 'invoice' && reason = 'requested'", '-created', 1, { s: sale.id });
  const e = own.length > 0 ? own[0] : null;
  if (e !== null && ['submitted', 'valid', 'cancelled'].indexOf(e.getString('status')) >= 0) return { state: 'done', e: e, cn: cn };
  if (e !== null && e.getString('status') === 'draft' && e.getString('note') === 'retry') return { state: 'done', e: e, cn: cn };
  if (sale.getInt('refunded_minor') >= sale.getInt('total_minor') + sale.getInt('rounding_minor') && sale.getInt('refunded_minor') > 0) return { state: 'refunded', cn: cn };
  const month = monthOf(sale.getString('day'));
  const md = monthDoc(app, sale.getString('outlet'), month);
  if (md !== null && md.getString('status') !== 'draft' && (util.jsonOf(md, 'sales', []) || []).indexOf(sale.id) >= 0) return { state: 'consolidated', cn: cn };
  if (localDay(app, sale.getString('outlet')) > cutoffOf(cn.c.config, month)) return { state: 'cutoff', cn: cn };
  return { state: 'open', e: e, cn: cn };
}

/** einvoices.request-get (public): the e-invoice request page of a receipt. */
function requestGetOp(ctx, p) {
  const util = u();
  const sale = saleByToken(ctx.app, util.req(p, 'token'));
  const outlet = ctx.app.findRecordById('outlets', sale.getString('outlet'));
  let st = requestState(ctx.app, sale);
  // A submitted request is asked about again here, at most every 10 seconds.
  if (st.state === 'done' && st.e.getString('status') === 'submitted' && Date.now() - Date.parse((st.e.getString('polled_at') || '1970-01-01').replace(' ', 'T')) > 10000) {
    poll(ctx.app, st.e);
    st = requestState(ctx.app, sale);
  }
  const cfg = st.cn ? st.cn.c.config : {};
  const e = st.e || null;
  return {
    state: st.state,
    outlet: { name: outlet.getString('name'), business: L('lib_settings').row(ctx.app).getString('business_name') },
    seller: st.cn ? { name: cfg.name || '', tin: cfg.tin || '' } : null,
    locale: L('lib_messaging').localeOf(ctx.app, outlet),
    language: L('lib_i18n').outletLanguage(outlet),
    timezone: outlet.getString('timezone'),
    currency: outlet.getString('currency'),
    receipt_no: sale.getString('receipt_no'),
    day: sale.getString('day'),
    closed_at: sale.getString('closed_at'),
    total_minor: sale.getInt('total_minor') + sale.getInt('rounding_minor'),
    cutoff: st.cn ? cutoffOf(cfg, monthOf(sale.getString('day'))) : '',
    id_types: P().RULES.id_types,
    states: P().RULES.states,
    request: e !== null ? { status: e.getString('status') === 'draft' ? 'waiting' : e.getString('status'), code: e.getString('code'), name: (util.jsonOf(e, 'buyer', {}) || {}).name || '', link: e.getString('status') === 'valid' ? P().link(e.getString('env'), e.getString('uuid'), e.getString('long_id')) : '', errors: e.getString('status') === 'invalid' ? (util.jsonOf(e, 'errors', []) || []).slice(0, 5) : [] } : null,
  };
}

function field(p, name, max, opts) {
  const util = u();
  const v = util.squash(util.str(p, name, ''));
  const o = opts || {};
  if (v === '' && o.required) throw util.fail(400, name + ' is required.', 'missing_param', { param: name });
  if (v.length > max) throw util.fail(400, name + ' is too long.', 'invalid_param', { param: name });
  if (v !== '' && o.re && !o.re.test(v)) throw util.fail(400, name + ' is not valid.', 'invalid_param', { param: name });
  return v;
}

/**
 * einvoices.request (public): a buyer's details for their own e-invoice:
 * checked, their TIN and id confirmed by the tax office, submitted at once.
 */
function requestOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const sale = saleByToken(app, util.req(p, 'token'));
  const st = requestState(app, sale);
  if (st.state !== 'open') throw util.fail(409, 'This receipt cannot get its own e-invoice here now.', 'request_' + st.state);
  const idTypes = P().RULES.id_types;
  const buyer = {
    name: field(p, 'name', 300, { required: true }),
    tin: field(p, 'tin', 20, { required: true, re: /^[A-Z]{1,2}[0-9]{6,14}$/ }).toUpperCase(),
    id_type: util.oneOf(p, 'id_type', idTypes, ''),
    id_value: field(p, 'id_value', 30, { required: true, re: /^[A-Za-z0-9-]{3,30}$/ }).toUpperCase().replace(/-/g, ''),
    sst: field(p, 'sst', 35, {}) || 'NA',
    ttx: 'NA',
    email: field(p, 'email', 320, { re: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ }),
    phone: field(p, 'phone', 20, { required: true, re: /^\+?[0-9 ]{7,20}$/ }).replace(/ /g, ''),
    address: { lines: [field(p, 'address', 150, { required: true })], city: field(p, 'city', 50, { required: true }), postcode: field(p, 'postcode', 10, { required: true, re: /^[0-9]{5}$/ }), state: util.oneOf(p, 'state', P().RULES.states.map((x) => x.code), ''), country: 'MYS' },
  };
  if (buyer.id_type === '') throw util.fail(400, 'id_type is required.', 'missing_param', { param: 'id_type' });
  if (buyer.address.state === '') throw util.fail(400, 'state is required.', 'missing_param', { param: 'state' });
  const cn = st.cn;
  // The tax office's word on the TIN and id (kept a day, so a retry does not ask again).
  const key = 'ro_tin_ok:' + $security.sha256(buyer.tin + '|' + buyer.id_type + '|' + buyer.id_value).slice(0, 32);
  let known = false;
  try {
    known = app.store().get(key) === true;
  } catch {
    known = false;
  }
  if (!known) {
    const v = P().validateTin(app, cn.c.env, cn.c.secrets, cn.c.config, buyer.tin, buyer.id_type, buyer.id_value);
    if (!v.ok) throw util.fail(503, 'The tax office cannot be reached right now. Try again in a few minutes.', 'provider_offline');
    if (!v.valid) throw util.fail(400, 'The tax office does not know this TIN with this id.', 'tin_invalid', { param: 'tin' });
    app.store().set(key, true);
  }
  let e = st.e;
  const over = ownOf(app, sale.id);
  if (e === null && over !== null && over.getString('status') === 'draft') e = over;
  if (e === null || e.getString('status') !== 'draft') {
    const pr = partsOf(sale, cn.c.config, false);
    e = newDoc(app, app.findRecordById('outlets', sale.getString('outlet')), { kind: 'invoice', reason: 'requested', sale: sale.id, month: monthOf(sale.getString('day')), sales: [sale.id], totals: { excl_minor: pr.excl, tax_minor: pr.tax, incl_minor: pr.incl, rounding_minor: pr.rounding, payable_minor: pr.payable } });
  }
  e.set('reason', 'requested');
  e.set('buyer', buyer);
  app.save(e);
  // The month's consolidated draft no longer holds this sale.
  const md = monthDoc(app, sale.getString('outlet'), monthOf(sale.getString('day')));
  if (md !== null && md.getString('status') === 'draft') ensureMonth(app, sale.getString('outlet'), monthOf(sale.getString('day')));
  try {
    submitDoc(app, app.findRecordById('einvoices', e.id), buyer.name + ' (buyer)');
  } catch (err) {
    if (util.statusOf(err) === 503) {
      // Kept: the minute job submits it once the tax office answers.
      return requestGetOp(ctx, { token: sale.getString('token') });
    }
    throw err;
  }
  return requestGetOp(ctx, { token: sale.getString('token') });
}

/* --------------------------------------------------------------- jobs */

/** The minute job: poll submitted documents; submit buyers' requests the tax office could not take earlier. */
function minute(app) {
  const util = u();
  // Stored dates read '2026-11-19 09:41:00.000Z': compare in that form.
  const cut = new Date(Date.now() - 30000).toISOString().replace('T', ' ');
  let n = 0;
  for (const e of util.findMany(app, 'einvoices', "status = 'submitted' && (polled_at = '' || polled_at <= {:c})", 'submitted_at', 20, { c: cut })) {
    poll(app, e);
    n++;
  }
  for (const e of util.findMany(app, 'einvoices', "status = 'draft' && reason = 'requested' && note = 'retry' && updated <= {:c}", 'updated', 5, { c: new Date(Date.now() - 120000).toISOString().replace('T', ' ') })) {
    try {
      submitDoc(app, e, (util.jsonOf(e, 'buyer', {}) || {}).name || '');
    } catch (err) {
      e.set('note', 'retry');
      app.save(e);
    }
  }
  return n;
}

/**
 * The daily job (plain code, never a trigger): after the cut-off day the
 * month's consolidated draft is built and the administrators are told it is
 * due; on the due day, again if still not submitted. Cancelling offers that
 * ran out become refund notes.
 */
function daily(app) {
  const util = u();
  for (const r of util.findMany(app, 'fiscal_outlets', "provider = 'myinvois' && status = 'connected'", '', 0)) {
    const outletId = r.getString('outlet');
    const cfg = util.jsonOf(r, 'config', {}) || {};
    const today = localDay(app, outletId);
    const month = util.addMonths(today.slice(0, 7) + '-01', -1).slice(0, 7);
    if (today <= cutoffOf(cfg, month)) continue;
    let e;
    try {
      e = ensureMonth(app, outletId, month);
    } catch (err) {
      console.error('[ro] e-invoice draft ' + month + ' failed:', err);
      continue;
    }
    if (e === null || e.getString('status') !== 'draft') continue;
    const reminded = e.getString('reminded_at');
    const dueDay = e.getString('due');
    if (reminded === '' || (today >= dueDay && reminded.slice(0, 10) < dueDay)) {
      const outlet = app.findRecordById('outlets', outletId);
      const t = util.jsonOf(e, 'totals', {}) || {};
      L('lib_notify').toAdmins(app, {
        kind: 'einvoice_due',
        title: 'Submit the consolidated e-invoice of ' + month + ' (' + outlet.getString('name') + ')',
        body: (today > dueDay ? 'It was due on ' : 'Due by ') + dueDay + ': ' + (t.receipts || 0) + ' receipts, ' + money(t.payable_minor || 0) + '.',
        link: '#/money?tab=einvoices&month=' + month,
        facts: [{ type: 'day', key: 'due', label: 'Due', value: dueDay }, { type: 'money', key: 'total', label: 'Total', amount_minor: Number(t.payable_minor || 0), currency: outlet.getString('currency') }],
        ref: 'einvoice_due:' + e.id + ':' + (today >= dueDay ? 'due' : 'cutoff'),
      });
      e.set('reminded_at', util.nowIso());
      app.save(e);
    }
  }
  // Cancelling offers past their 72 hours: the refunds get their notes.
  for (const e of util.findMany(app, 'einvoices', "cancel_suggested = true && status = 'valid'", '', 50)) {
    if ((Date.now() - Date.parse(e.getString('validated_at').replace(' ', 'T'))) / 3600000 < P().RULES.cancel_hours) continue;
    const sale = util.byId(app, 'sales', e.getString('sale'));
    if (sale !== null) for (const rf of util.findMany(app, 'refunds', 'sale = {:s}', 'number', 0, { s: sale.id })) noteFor(app, e, sale, rf);
    e.set('cancel_suggested', false);
    app.save(e);
  }
}

/** For the month close: the e-invoice state of a month (fiscal.period). */
function monthFacts(app, outletId, month) {
  const util = u();
  const cn = connOf(app, outletId);
  if (cn === null) return null;
  const doc = monthDoc(app, outletId, month);
  const pl = doc === null || doc.getString('status') === 'draft' ? plan(app, outletId, month, cn.c.config) : null;
  const count = (sql) => util.count(app, 'SELECT COUNT(*) AS n FROM einvoices WHERE outlet = {:o} AND ' + sql, { o: outletId, m: month });
  return {
    consolidated: doc !== null ? { id: doc.id, code: doc.getString('code'), status: doc.getString('status'), receipts: (util.jsonOf(doc, 'sales', []) || []).length } : null,
    receipts_to_consolidate: pl !== null ? pl.totals.receipts : 0,
    payable_minor: pl !== null ? pl.totals.payable_minor : Number((util.jsonOf(doc, 'totals', {}) || {}).payable_minor || 0),
    due: dueOf(month),
    cutoff: cutoffOf(cn.c.config, month),
    drafts: count("status = 'draft' AND kind != 'consolidated'"),
    invalid: count("status = 'invalid'"),
    submitted_waiting: count("status = 'submitted'"),
    refund_notes_draft: count("status = 'draft' AND kind = 'refund_note'"),
    cancel_offers: count('cancel_suggested = true'),
    requests: count("reason = 'requested' AND month = {:m}"),
  };
}

module.exports = {
  connOf: connOf,
  onSale: onSale,
  onRefund: onRefund,
  plan: plan,
  ensureMonth: ensureMonth,
  submitDoc: submitDoc,
  poll: poll,
  view: view,
  receiptLine: receiptLine,
  listOp: listOp,
  getOp: getOp,
  prepareOp: prepareOp,
  submitOp: submitOp,
  cancelOp: cancelOp,
  refreshOp: refreshOp,
  requestGetOp: requestGetOp,
  requestOp: requestOp,
  minute: minute,
  daily: daily,
  monthFacts: monthFacts,
  partsOf: partsOf,
  cutoffOf: cutoffOf,
  dueOf: dueOf,
};
