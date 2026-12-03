/// <reference path="../pb_data/types.d.ts" />
/**
 * The fiscal layer (phase6-contract section 2): what the law of an outlet
 * asks (lib_packs.resolve(app, outlet, 'fiscal')), the provider that meets
 * it, the register's gate, and the signing device's transactions.
 *
 * FiscalProvider interface (PROVIDERS below), each fn(app, fo, tx):
 *   startTransaction   open a transaction on the signing device
 *   finishTransaction  close it with the sale's amounts; answers what the receipt prints
 *   cancel             close a transaction whose check was voided or merged away
 *   dayClose           at the trading day close: transactions left open are cancelled
 *   status             the device or service as it reports itself now
 * Providers: `none`; `fiskaly` (Germany, SIGN DE cloud TSE,
 * lib_fiscal_fiskaly.js); `myinvois` (Malaysia, an e-document provider: it
 * signs no sale; e-invoices live in lib_einvoices.js).
 *
 * The gate: where the outlet's packs say fiscal.required and no provider of
 * that kind is connected, no check opens and no sale is written (409
 * fiscal_blocked) until a person connects the provider or records that a
 * certified till is used alongside; then this app keeps non-fiscal records
 * and its receipts say "Not a fiscal receipt".
 *
 * Transactions (fiscal_tx) are written inside the register's transactions
 * (event subscribers below) in a due state; the signing calls run after the
 * commit (fiscal.pb.js, record hooks), so a slow or absent device never
 * holds the database. When the device cannot be reached the sale is still
 * written (AEAO zu § 146a, Nr. 1.14: the system may be used on, the failure
 * shows on the receipt, its times and reason are documented): the sale's
 * fiscal says failed, the outlet's outage log records it, and the minute job
 * signs it once the device answers again (marked late). Never a made-up
 * signature.
 *
 * TSE transactions (KassenSichV, AEAO zu § 146a Nr. 2.2.3.6): a receipt
 * transaction starts when a check opens and finishes at payment (process
 * type Kassenbeleg, amounts by VAT rate and by payment type); each send of a
 * table check (dine in, tab, QR) is its own order transaction (Bestellung:
 * quantity, text, price per unit), and a voided sent line an order with a
 * negative quantity; the receipt prints the start of the first order. A
 * refund or a reopened sale is a receipt with negative amounts.
 */

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}

const TABLE_MODES = ['dine_in', 'tab', 'qr'];
const DOWN_MS = 30000;
const DOWN_KEY = 'ro_fiscal_down:';

/* ------------------------------------------------------------ providers */

function fk() {
  return L('lib_fiscal_fiskaly');
}

const PROVIDERS = {
  none: {
    code: 'none',
    kind: 'none',
    signs: false,
    startTransaction: () => ({ ok: true }),
    finishTransaction: () => ({ ok: true, printable: null }),
    cancel: () => ({ ok: true }),
    dayClose: () => ({ ok: true }),
    status: () => ({ ok: true }),
  },
  fiskaly: {
    code: 'fiskaly',
    kind: 'tse',
    signs: true,
    countries: ['DE'],
    startTransaction: (app, fo, tx) => fk().upsert(app, fo.secrets, fo.config, tx.tx_id, tx.revision + 1, { state: 'ACTIVE' }, 6),
    finishTransaction: (app, fo, tx) => fk().upsert(app, fo.secrets, fo.config, tx.tx_id, tx.revision + 1, { state: 'FINISHED', schema: tx.schema }, 10),
    cancel: (app, fo, tx) => fk().upsert(app, fo.secrets, fo.config, tx.tx_id, tx.revision + 1, { state: 'CANCELLED', schema: { standard_v1: { receipt: { receipt_type: 'CANCELLATION', amounts_per_vat_rate: [{ vat_rate: 'NULL', amount: '0.00' }] } } } }, 8),
    dayClose: () => ({ ok: true }),
    status: (app, fo) => fk().tssStatus(app, fo.secrets, fo.config),
  },
  myinvois: {
    code: 'myinvois',
    kind: 'myinvois',
    signs: false,
    countries: ['MY'],
    startTransaction: () => ({ ok: true }),
    finishTransaction: () => ({ ok: true, printable: null }),
    cancel: () => ({ ok: true }),
    dayClose: () => ({ ok: true }),
    status: (app, fo) => {
      const t = L('lib_fiscal_myinvois').token(app, fo.env, fo.secrets, fo.config, true);
      return t.error ? { ok: false, error: t.error, offline: !t.status || t.status >= 500 } : { ok: true };
    },
  },
};

/** The providers that meet a fiscal kind (the pack's fiscal.kind). */
function providersFor(kind) {
  return Object.keys(PROVIDERS).filter((k) => k !== 'none' && PROVIDERS[k].kind === kind);
}

/* ---------------------------------------------------------------- rows */

function rowOf(app, outletId) {
  return u().findOne(app, 'fiscal_outlets', 'outlet = {:o}', { o: outletId });
}

function ensureRow(app, outletId) {
  let r = rowOf(app, outletId);
  if (r !== null) return r;
  r = u().newRecord(app, 'fiscal_outlets');
  r.set('outlet', outletId);
  r.set('provider', 'none');
  r.set('status', 'off');
  r.set('config', {});
  r.set('secrets', '');
  r.set('outages', []);
  r.set('last_signature', {});
  app.save(r);
  return r;
}

/** The sealed credentials of a row (never leaves this module's providers). */
function secretsOf(rec) {
  const s = rec.getString('secrets');
  if (s === '') return {};
  try {
    return JSON.parse(L('lib_seal').unseal(null, s)) || {};
  } catch (err) {
    console.error('[ro] fiscal credentials could not be read:', err);
    return {};
  }
}

function setSecrets(rec, obj) {
  rec.set('secrets', Object.keys(obj || {}).length > 0 ? L('lib_seal').seal(null, JSON.stringify(obj)) : '');
}

/** What a provider call needs: { provider, status, env, config, secrets }. */
function connection(rec) {
  return { provider: rec.getString('provider'), status: rec.getString('status'), env: rec.getString('env'), config: u().jsonOf(rec, 'config', {}) || {}, secrets: secretsOf(rec) };
}

/* ---------------------------------------------------------- requirement */

/** What the outlet's packs say on a day: { required, kind, pack, reason, sources }. */
function requirement(app, outletId, day) {
  const r = L('lib_packs').resolve(app, outletId, 'fiscal', day);
  const v = r.values || {};
  const info = Array.isArray(v.info) ? v.info : [];
  const first = info[0] || null;
  return {
    required: v.required === true,
    kind: typeof v.kind === 'string' ? v.kind : '',
    pack: r.from.required || r.from.kind || '',
    reason: first !== null ? String(first.text || '') : '',
    sources: first !== null && Array.isArray(first.src) ? first.src.map((s) => ({ title: s.title || '', url: s.url || '', retrieved: s.retrieved || '' })) : [],
  };
}

/** Is the outlet's fiscal duty met? The gate's whole decision. */
function decide(app, outletId) {
  const req = requirement(app, outletId);
  const rec = rowOf(app, outletId);
  const provider = rec !== null ? rec.getString('provider') : 'none';
  const connected = rec !== null && rec.getString('status') === 'connected' && provider !== 'none';
  const external = rec !== null && rec.getBool('external');
  const meets = connected && req.kind !== '' && PROVIDERS[provider] && PROVIDERS[provider].kind === req.kind;
  return { req: req, rec: rec, provider: connected ? provider : 'none', connected: connected, external: external, blocked: req.required && !meets && !external };
}

/** The register's gate: 409 fiscal_blocked while the outlet may not record sales here. */
function gate(app, outletId) {
  // A connected provider (chosen for this outlet's kind when it was connected) or a till alongside: nothing to ask the packs.
  const rec = rowOf(app, outletId);
  if (rec !== null && (rec.getBool('external') || (rec.getString('status') === 'connected' && rec.getString('provider') !== 'none'))) return;
  const d = decide(app, outletId);
  if (!d.blocked) return;
  const words = (d.req.reason !== '' ? d.req.reason + ' ' : 'The rules of this outlet ask for a fiscal device or service. ') + 'Connect one in Settings, Outlets, Fiscal, or record there that a certified till is used alongside.';
  throw u().fail(409, words, 'fiscal_blocked', { outlet: outletId, kind: d.req.kind, pack: d.req.pack });
}

/** register.state's fiscal block: { blocked, required, kind, pack, reason, sources, provider, connected, external, outage_since, providers }. */
function registerView(app, outletId) {
  const d = decide(app, outletId);
  return {
    blocked: d.blocked,
    required: d.req.required,
    kind: d.req.kind,
    pack: d.req.pack,
    reason: d.req.reason,
    sources: d.req.sources,
    provider: d.provider,
    connected: d.connected,
    external: d.external,
    outage_since: d.rec !== null ? d.rec.getString('outage_since') : '',
    providers: providersFor(d.req.kind),
  };
}

/* --------------------------------------------------------- tse amounts */

function vatAmounts(sale, withTips) {
  const util = u();
  const tax = util.jsonOf(sale, 'tax', []) || [];
  const by = {};
  const order = [];
  let covered = 0;
  for (const x of tax) {
    const name = fk().vatName(x.rate_bp);
    if (name === '') return { error: 'The TSE has no VAT rate of ' + Number(x.rate_bp) / 100 + '%.', code: 'unsupported_vat_rate' };
    const gross = Number(x.base_minor || 0) + Number(x.tax_minor || 0);
    if (by[name] === undefined) {
      by[name] = 0;
      order.push(name);
    }
    by[name] += gross;
    covered += gross;
  }
  // Untaxed parts, cash rounding and tips are outside VAT (vat_rate NULL).
  const rest = sale.getInt('total_minor') - covered + sale.getInt('rounding_minor') + (withTips === false ? 0 : sale.getInt('tips_minor'));
  if (rest !== 0) {
    if (by.NULL === undefined) {
      by.NULL = 0;
      order.push('NULL');
    }
    by.NULL += rest;
  }
  if (order.length === 0) {
    by.NULL = 0;
    order.push('NULL');
  }
  return { list: order.map((k) => ({ vat_rate: k, minor: by[k] })) };
}

function payAmounts(sale, outlet) {
  const util = u();
  const pays = util.jsonOf(sale, 'payments', []) || [];
  const tenders = util.jsonOf(outlet, 'tenders', []) || [];
  const kindOf = (code, k) => {
    if (k) return k;
    const t = tenders.filter((x) => x && x.code === code)[0];
    return t ? t.kind : '';
  };
  const by = { CASH: 0, NON_CASH: 0 };
  for (const p of pays) {
    const type = kindOf(p.tender, p.kind) === 'cash' ? 'CASH' : 'NON_CASH';
    by[type] += Number(p.amount_minor || 0) + Number(p.tip_minor || 0);
  }
  return ['CASH', 'NON_CASH'].filter((k) => by[k] !== 0).map((k) => ({ payment_type: k, minor: by[k] }));
}

function receiptSchema(type, vats, pays, currency, sign) {
  const s = sign || 1;
  const receipt = { receipt_type: type, amounts_per_vat_rate: vats.map((x) => ({ vat_rate: x.vat_rate, amount: fk().amount(s * x.minor) })) };
  if (pays.length > 0) receipt.amounts_per_payment_type = pays.map((x) => ({ payment_type: x.payment_type, amount: fk().amount(s * x.minor), currency_code: currency || 'EUR' }));
  return { standard_v1: { receipt: receipt } };
}

/** Scale a list of { minor } to a total, largest remainder (a refund's share of each VAT rate). */
function scaleTo(list, total) {
  const sum = list.reduce((a, x) => a + x.minor, 0);
  if (sum === 0) return list.map((x, i) => Object.assign({}, x, { minor: i === 0 ? total : 0 }));
  const raw = list.map((x) => (x.minor * total) / sum);
  const out = raw.map((r) => (r < 0 ? Math.ceil(r) : Math.floor(r)));
  let left = total - out.reduce((a, b) => a + b, 0);
  const idx = raw.map((r, i) => ({ i: i, f: Math.abs(r - out[i]) })).sort((a, b) => b.f - a.f);
  for (let k = 0; left !== 0 && k < idx.length * 2; k++) {
    const i = idx[k % idx.length].i;
    out[i] += left > 0 ? 1 : -1;
    left += left > 0 ? -1 : 1;
  }
  return list.map((x, i) => Object.assign({}, x, { minor: out[i] }));
}

/* -------------------------------------------------------- tx records */

function newTx(app, outletId, kind, fields) {
  const util = u();
  const t = util.newRecord(app, 'fiscal_tx');
  t.set('outlet', outletId);
  t.set('kind', kind);
  t.set('provider', 'fiskaly');
  t.set('tx_id', fk().uuid());
  t.set('revision', 0);
  t.set('tries', 0);
  for (const k of Object.keys(fields)) t.set(k, fields[k]);
  app.save(t);
  return t;
}

function receiptTx(app, checkId) {
  const list = u().findMany(app, 'fiscal_tx', "check = {:c} && kind = 'receipt' && state != 'finished' && state != 'cancelled' && state != 'cancel_due'", '-created', 1, { c: checkId });
  return list.length > 0 ? list[0] : null;
}

/** Does this outlet sign on a TSE now (fiskaly connected)? The row, or null. */
function tseRow(app, outletId) {
  const r = rowOf(app, outletId);
  return r !== null && r.getString('provider') === 'fiskaly' && r.getString('status') === 'connected' ? r : null;
}

/* --------------------------------------------------- event subscribers */

/** check.opened: a TSE outlet starts the check's receipt transaction (after the commit). */
function onOpened(ctx, p) {
  const c = p && p.check;
  if (!c || tseRow(ctx.app, c.outlet) === null) return;
  newTx(ctx.app, c.outlet, 'receipt', { check: c.id, state: 'start_due', training: c.training === true });
}

/** check.reopened: the reversed sale is signed as a negative receipt; the check gets a new receipt transaction. */
function onReopened(ctx, p) {
  const c = p && p.check;
  if (!c) return;
  const app = ctx.app;
  if (tseRow(app, c.outlet) !== null) {
    const rf = u().findMany(app, 'refunds', "sale = {:s} && kind = 'reopen'", '-number', 1, { s: p.sale });
    if (rf.length > 0) refundTx(app, rf[0]);
    newTx(app, c.outlet, 'receipt', { check: c.id, state: 'start_due', training: c.training === true });
  }
  const back = u().findMany(app, 'refunds', "sale = {:s} && kind = 'reopen'", '-number', 1, { s: p.sale });
  if (back.length > 0) L('lib_einvoices').onRefund(app, p.sale, back[0]);
}

/** check.fired: each send of a table check is an order transaction (quantity, text, price per unit). */
function onFired(ctx, p) {
  const c = p && p.check;
  if (!c || TABLE_MODES.indexOf(c.mode) < 0 || tseRow(ctx.app, c.outlet) === null) return;
  const lines = (p.lines || []).map((l) => ({ quantity: String(l.qty), text: String(l.name || '').slice(0, 255), unit_minor: Number(l.unit_minor || 0), line: l.id }));
  if (lines.length === 0) return;
  const util = u();
  for (const l of lines) {
    if (l.unit_minor === 0) {
      const r = util.byId(ctx.app, 'check_lines', l.line);
      l.unit_minor = r !== null ? r.getInt('unit_minor') : 0;
    }
  }
  newTx(ctx.app, c.outlet, 'order', { check: c.id, state: 'order_due', training: c.training === true, lines: lines });
}

/** check.voided: a voided sent line of a table check is an order with a negative quantity; a voided check cancels its receipt transaction. */
function onVoided(ctx, p) {
  const c = p && p.check;
  if (!c || tseRow(ctx.app, c.outlet) === null) return;
  const sent = (p.lines || []).filter((l) => String(l.fired_at || '') !== '');
  if (sent.length > 0 && TABLE_MODES.indexOf(c.mode) >= 0) newTx(ctx.app, c.outlet, 'order', { check: c.id, state: 'order_due', training: c.training === true, lines: sent.map((l) => ({ quantity: String(-l.qty), text: String(l.name || '').slice(0, 255), unit_minor: Number(l.unit_minor || 0), line: l.id })) });
  if (p.whole === true) {
    const t = receiptTx(ctx.app, c.id);
    if (t !== null) {
      t.set('state', 'cancel_due');
      ctx.app.save(t);
    }
  }
}

/** check.merged: the checks merged away end their receipt transactions (their lines are on the check they joined). */
function onMerged(ctx, p) {
  for (const f of (p && p.from) || []) {
    if (!f || !f.id) continue;
    const t = receiptTx(ctx.app, f.id);
    if (t !== null) {
      t.set('state', 'cancel_due');
      ctx.app.save(t);
    }
  }
}

/**
 * check.closed: the sale records how it is fiscal. A TSE outlet finishes
 * the receipt transaction with the sale's amounts (after the commit); an
 * outlet with a certified till alongside marks the sale non-fiscal; an
 * e-document outlet tracks the sale for its e-invoices.
 */
function onClosed(ctx, p) {
  const app = ctx.app;
  const s = p && p.sale;
  if (!s || !s.id) return;
  const rec = rowOf(app, s.outlet);
  if (rec === null) return;
  const connected = rec.getString('status') === 'connected' && rec.getString('provider') !== 'none';
  const d = { connected: connected, provider: connected ? rec.getString('provider') : 'none', external: rec.getBool('external') };
  const sale = app.findRecordById('sales', s.id);
  if (d.connected && d.provider === 'fiskaly') {
    const outlet = app.findRecordById('outlets', s.outlet);
    const vats = vatAmounts(sale);
    let t = receiptTx(app, s.check);
    const fields = { sale: sale.id, training: sale.getBool('training'), receipt_type: sale.getBool('training') ? 'TRAINING' : 'RECEIPT' };
    if (vats.error) {
      fields.state = 'failed';
      fields.error = vats.error;
      fields.error_code = vats.code;
    } else {
      fields.state = 'finish_due';
      fields.schema = receiptSchema(fields.receipt_type, vats.list, payAmounts(sale, outlet), outlet.getString('currency'));
    }
    if (t === null) t = newTx(app, s.outlet, 'receipt', Object.assign({ check: s.check }, fields));
    else {
      for (const k of Object.keys(fields)) t.set(k, fields[k]);
      app.save(t);
    }
    sale.set('fiscal', vats.error ? { mode: 'tse', provider: 'fiskaly', status: 'failed', reason: vats.error, failed_at: u().nowIso() } : { mode: 'tse', provider: 'fiskaly', status: 'pending' });
    app.save(sale);
  } else if (d.external && !d.connected) {
    sale.set('fiscal', { mode: 'external', nonfiscal: true });
    app.save(sale);
  } else if (d.connected && d.provider === 'myinvois') {
    sale.set('fiscal', { mode: 'einvoice', provider: 'myinvois' });
    app.save(sale);
    L('lib_einvoices').onSale(app, sale);
  }
}

/** A refund (or a reopen's reversal) on a TSE outlet: a receipt with negative amounts. */
function refundTx(app, rf) {
  const sale = app.findRecordById('sales', rf.getString('sale'));
  const outlet = app.findRecordById('outlets', sale.getString('outlet'));
  const vats = vatAmounts(sale);
  const kind = rf.getString('kind');
  const fields = { sale: sale.id, refund: rf.id, training: rf.getBool('training'), receipt_type: rf.getBool('training') ? 'TRAINING' : 'RECEIPT' };
  if (vats.error) {
    fields.state = 'failed';
    fields.error = vats.error;
    fields.error_code = vats.code;
  } else {
    // A reopen reverses the whole sale (tips too); a refund gives back its amount, shared over the sale's rates.
    const amount = rf.getInt('amount_minor');
    const list = kind === 'reopen' ? vats.list : scaleTo(vatAmounts(sale, false).list, amount);
    const tender = rf.getString('tender_kind') === 'cash' ? 'CASH' : 'NON_CASH';
    const pays = kind === 'reopen' ? payAmounts(sale, outlet) : [{ payment_type: tender, minor: amount }];
    fields.state = 'finish_due';
    fields.schema = receiptSchema(fields.receipt_type, list, pays, outlet.getString('currency'), -1);
  }
  rf.set('fiscal', vats.error ? { mode: 'tse', provider: 'fiskaly', status: 'failed', reason: vats.error, failed_at: u().nowIso() } : { mode: 'tse', provider: 'fiskaly', status: 'pending' });
  app.save(rf);
  return newTx(app, sale.getString('outlet'), 'refund', fields);
}

/** sale.refunded: the TSE signs the refund; e-invoices make a refund note where one is due. */
function onRefunded(ctx, p) {
  const app = ctx.app;
  if (!p || !p.refund || !p.sale) return;
  const rf = app.findRecordById('refunds', p.refund.id);
  const fo = rowOf(app, p.sale.outlet);
  if (tseRow(app, p.sale.outlet) !== null) refundTx(app, rf);
  else if (fo !== null && fo.getBool('external')) {
    rf.set('fiscal', { mode: 'external', nonfiscal: true });
    app.save(rf);
  }
  L('lib_einvoices').onRefund(app, p.sale.id, rf);
}

/** day.closed: the provider's day close; a TSE cancels receipt transactions whose checks are gone. */
function onDayClosed(ctx, p) {
  const app = ctx.app;
  if (!p || !p.outlet || tseRow(app, p.outlet) === null) return;
  const rows = u().rows(app, "SELECT t.id AS id FROM fiscal_tx t LEFT JOIN checks c ON c.id = t.[[check]] WHERE t.outlet = {:o} AND t.kind = 'receipt' AND t.state IN ('active', 'start_due') AND (c.id IS NULL OR c.status IN ('void', 'merged'))", { id: '' }, { o: p.outlet });
  for (const r of rows) {
    const t = app.findRecordById('fiscal_tx', r.id);
    t.set('state', 'cancel_due');
    app.save(t);
  }
}

/* ------------------------------------------------- after the commit */

function isDown(app, outletId) {
  try {
    const at = app.store().get(DOWN_KEY + outletId);
    return typeof at === 'number' && Date.now() - at < DOWN_MS;
  } catch {
    return false;
  }
}

function markDown(app, rec, outletId, reason) {
  app.store().set(DOWN_KEY + outletId, Date.now());
  const util = u();
  if (rec.getString('outage_since') === '') {
    rec.set('outage_since', util.nowIso());
    const list = util.jsonOf(rec, 'outages', []) || [];
    list.unshift({ from: util.nowIso(), to: '', reason: util.clip(reason, 300), count: 0 });
    rec.set('outages', list.slice(0, 200));
  }
  const list = util.jsonOf(rec, 'outages', []) || [];
  if (list.length > 0 && list[0].to === '') list[0].count = Number(list[0].count || 0) + 1;
  rec.set('outages', list);
  rec.set('last_error', util.clip(reason, 600));
  rec.set('last_error_at', util.nowIso());
  app.save(rec);
}

function markUp(app, rec, signature) {
  const util = u();
  try {
    app.store().remove(DOWN_KEY + rec.getString('outlet'));
  } catch {
    /* nothing kept */
  }
  if (rec.getString('outage_since') !== '') {
    const list = util.jsonOf(rec, 'outages', []) || [];
    if (list.length > 0 && list[0].to === '') list[0].to = util.nowIso();
    rec.set('outages', list);
    rec.set('outage_since', '');
  }
  rec.set('last_ok_at', util.nowIso());
  if (signature) rec.set('last_signature', signature);
  app.save(rec);
}

function failTx(app, t, fo, r, offline) {
  const util = u();
  const tries = t.getInt('tries') + 1;
  t.set('state', 'failed');
  t.set('tries', tries);
  t.set('error', util.clip(r.error || 'No answer.', 600));
  t.set('error_code', util.clip(r.code || (offline ? 'offline' : 'refused'), 60));
  t.set('next_try_at', new Date(Date.now() + Math.min(60, Math.pow(2, Math.min(tries, 6))) * 60000).toISOString());
  app.save(t);
  if (offline) markDown(app, fo, t.getString('outlet'), r.error || 'The TSE could not be reached.');
  else {
    fo.set('last_error', util.clip(r.error || '', 600));
    fo.set('last_error_at', util.nowIso());
    app.save(fo);
  }
  // A sale or refund waiting for its signature shows the failure (the receipt says so).
  const target = t.getString('refund') !== '' ? util.byId(app, 'refunds', t.getString('refund')) : t.getString('sale') !== '' ? util.byId(app, 'sales', t.getString('sale')) : null;
  if (target !== null && (t.getString('kind') === 'receipt' || t.getString('kind') === 'refund')) {
    const was = util.jsonOf(target, 'fiscal', {}) || {};
    if (was.status !== 'signed') {
      target.set('fiscal', { mode: 'tse', provider: 'fiskaly', status: 'failed', reason: util.clip(r.error || 'The TSE could not be reached.', 300), failed_at: was.failed_at || util.nowIso() });
      app.save(target);
    }
  }
}

/** The first order of a check (the receipt prints its start, AEAO zu § 146a Nr. 2.2.3.6.2). */
function firstOrder(app, checkId) {
  const list = u().findMany(app, 'fiscal_tx', "check = {:c} && kind = 'order' && state = 'finished'", 'created', 1, { c: checkId });
  if (list.length === 0) return '';
  const r = u().jsonOf(list[0], 'result', {}) || {};
  return r.time_start === undefined ? '' : String(r.time_start);
}

/** Run a due transaction against its provider (fiscal.pb.js calls this after the commit). */
function processTx(app, t) {
  const util = u();
  const state = t.getString('state');
  if (['start_due', 'order_due', 'finish_due', 'cancel_due'].indexOf(state) < 0) return;
  const fo = rowOf(app, t.getString('outlet'));
  if (fo === null || fo.getString('status') !== 'connected' || fo.getString('provider') !== t.getString('provider')) {
    t.set('state', state === 'cancel_due' ? 'cancelled' : 'failed');
    t.set('error', 'The fiscal provider was disconnected.');
    t.set('error_code', 'disconnected');
    app.save(t);
    return;
  }
  const prov = PROVIDERS[fo.getString('provider')];
  const conn = connection(fo);
  const tx = { tx_id: t.getString('tx_id'), revision: t.getInt('revision'), schema: util.jsonOf(t, 'schema', null) };
  if (state === 'cancel_due') {
    if (tx.revision === 0) {
      t.set('state', 'cancelled');
      app.save(t);
      return;
    }
    if (isDown(app, fo.getString('outlet'))) return failTx(app, t, fo, { error: 'The TSE did not answer a moment ago; this transaction is cancelled once it does.' }, true);
    const r = prov.cancel(app, conn, tx);
    if (!r.ok) return failTx(app, t, fo, r, r.offline);
    t.set('state', 'cancelled');
    t.set('revision', tx.revision + 1);
    t.set('result', r.result);
    t.set('finished_at', util.nowIso());
    app.save(t);
    return;
  }
  if (isDown(app, fo.getString('outlet'))) return failTx(app, t, fo, { error: 'The TSE did not answer a moment ago.' }, true);
  if (tx.revision === 0) {
    const r = prov.startTransaction(app, conn, tx);
    if (!r.ok) return failTx(app, t, fo, r, r.offline);
    tx.revision = 1;
    t.set('revision', 1);
    t.set('started_at', util.nowIso());
    t.set('result', r.result);
    if (state === 'start_due') {
      t.set('state', 'active');
      app.save(t);
      markUp(app, fo, null);
      return;
    }
  }
  if (state === 'order_due') {
    const lines = util.jsonOf(t, 'lines', []) || [];
    tx.schema = { standard_v1: { order: { line_items: lines.map((l) => ({ quantity: l.quantity, text: l.text || '-', price_per_unit: fk().amount(l.unit_minor) })) } } };
    t.set('schema', tx.schema);
  }
  const r = prov.finishTransaction(app, conn, tx);
  if (!r.ok) {
    app.save(t);
    return failTx(app, t, fo, r, r.offline);
  }
  const pr = fk().printable(r.result);
  const wasFailed = t.getInt('tries') > 0;
  t.set('state', 'finished');
  t.set('revision', tx.revision + 1);
  t.set('result', r.result);
  t.set('finished_at', util.nowIso());
  t.set('late', wasFailed);
  t.set('error', '');
  app.save(t);
  markUp(app, fo, { tx_number: pr.tx_number, signature_counter: pr.signature_counter, at: util.nowIso(), kind: t.getString('kind') });
  const target = t.getString('refund') !== '' ? util.byId(app, 'refunds', t.getString('refund')) : t.getString('kind') === 'receipt' && t.getString('sale') !== '' ? util.byId(app, 'sales', t.getString('sale')) : null;
  if (target !== null) {
    const was = util.jsonOf(target, 'fiscal', {}) || {};
    const f = Object.assign({ mode: 'tse', provider: 'fiskaly', status: 'signed' }, pr);
    const first = t.getString('check') !== '' ? firstOrder(app, t.getString('check')) : '';
    if (first !== '') f.first_order = first;
    if (was.status === 'failed') {
      f.late = true;
      f.failed_at = was.failed_at || '';
      f.failed_reason = was.reason || '';
    }
    target.set('fiscal', f);
    app.save(target);
  }
}

/** fiscal.pb.js: a fiscal_tx row was saved (after the commit). Never throws. */
function afterSave(id) {
  const app = $app.store().get('ro_app') || $app;
  try {
    const t = u().byId(app, 'fiscal_tx', id);
    if (t !== null) processTx(app, t);
  } catch (err) {
    console.error('[ro] fiscal transaction ' + id + ' failed:', err);
  }
}

/** The due state a failed transaction goes back to (or cancelled when its check is gone before it ever started). */
function dueStateOf(app, t) {
  if (t.getString('kind') === 'order') return 'order_due';
  const schema = t.getString('schema');
  if (schema !== '' && schema !== 'null') return 'finish_due';
  if (t.getString('kind') === 'receipt' && t.getString('sale') === '') {
    const c = u().byId(app, 'checks', t.getString('check'));
    if (c === null || c.getString('status') !== 'open') return t.getInt('revision') === 0 ? 'cancelled' : 'cancel_due';
    return t.getInt('revision') === 0 ? 'start_due' : 'active';
  }
  return 'cancel_due';
}

/** The minute job: transactions that failed get another try once their time comes (a working device signs them late). */
function retryDue(app) {
  const util = u();
  // Stored dates read '2026-11-19 09:41:00.000Z': compare in that form.
  const now = new Date().toISOString().replace('T', ' ');
  const rows = util.findMany(app, 'fiscal_tx', "state = 'failed' && error_code != 'disconnected' && error_code != 'unsupported_vat_rate' && next_try_at <= {:n}", 'created', 50, { n: now });
  const seen = {};
  for (const t of rows) {
    const o = t.getString('outlet');
    if (seen[o] === 'down') continue;
    t.set('state', dueStateOf(app, t));
    app.save(t);
    const after = app.findRecordById('fiscal_tx', t.id);
    if (after.getString('state') === 'failed' && isDown(app, o)) seen[o] = 'down';
  }
  return rows.length;
}

/** cron_fiscal.js, every minute: signatures to retry, e-invoices to ask about (only while a provider is connected). */
function minute(app) {
  if (u().count(app, "SELECT COUNT(*) AS n FROM fiscal_outlets WHERE status = 'connected'", {}) === 0) return;
  retryDue(app);
  L('lib_einvoices').minute(app);
}

/** Retry now (fiscal.retry): every failed transaction of an outlet, oldest first. */
function retryOutlet(app, outletId) {
  try {
    app.store().remove(DOWN_KEY + outletId);
  } catch {
    /* nothing kept */
  }
  const rows = u().findMany(app, 'fiscal_tx', "outlet = {:o} && state = 'failed' && error_code != 'disconnected' && error_code != 'unsupported_vat_rate'", 'created', 100, { o: outletId });
  let done = 0;
  for (const t of rows) {
    t.set('next_try_at', new Date(Date.now() - 1000).toISOString());
    t.set('state', dueStateOf(app, t));
    app.save(t);
    const after = app.findRecordById('fiscal_tx', t.id);
    if (after.getString('state') === 'finished' || after.getString('state') === 'active' || after.getString('state') === 'cancelled') done++;
    else if (isDown(app, outletId)) break;
  }
  return { tried: rows.length, done: done };
}

/* ------------------------------------------------------------ receipts */

/** What a receipt prints about the law (lib_sales.view): the TSE fields, the failure, the non-fiscal mark, the e-invoice request. */
function receiptOf(app, sale) {
  const util = u();
  const f = util.jsonOf(sale, 'fiscal', {}) || {};
  const out = Object.keys(f).length > 0 ? Object.assign({}, f) : null;
  if (f.mode === 'einvoice' && !sale.getBool('training')) {
    const e = L('lib_einvoices').receiptLine(app, sale);
    if (e !== null) return Object.assign(out || {}, { einvoice: e });
  }
  return out;
}

module.exports = {
  PROVIDERS: PROVIDERS,
  providersFor: providersFor,
  rowOf: rowOf,
  ensureRow: ensureRow,
  secretsOf: secretsOf,
  setSecrets: setSecrets,
  connection: connection,
  requirement: requirement,
  decide: decide,
  gate: gate,
  registerView: registerView,
  onOpened: onOpened,
  onReopened: onReopened,
  onFired: onFired,
  onVoided: onVoided,
  onMerged: onMerged,
  onClosed: onClosed,
  onRefunded: onRefunded,
  onDayClosed: onDayClosed,
  processTx: processTx,
  afterSave: afterSave,
  retryDue: retryDue,
  minute: minute,
  retryOutlet: retryOutlet,
  receiptOf: receiptOf,
  newTx: newTx,
  vatAmounts: vatAmounts,
};
