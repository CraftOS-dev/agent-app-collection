/// <reference path="../pb_data/types.d.ts" />
/**
 * Tax classes and dated tax rates per outlet (BUILD_SPEC 4.1).
 *
 * A class (food, drink, alcohol, service, exempt and the country's own, such
 * as food_cold or milk_drink) is shared by every outlet; menu items carry
 * one. A rate belongs to an outlet and a class, applies to a consumption
 * mode (all, dine_in, takeaway, delivery), stacks in stack_order, may be
 * compound (taxed on a tax-inclusive base), may override the outlet's
 * inclusive or exclusive mode, and is dated (effective_from, effective_to,
 * both inclusive, empty = open). Changing a rate that was already in force
 * ends the old row the day before and starts a new one, so history stays.
 *
 *   ratesFor(app, outletId, day, mode) -> [{ id, class, class_code, name, label, rate_bp, mode,
 *                                           stack_order, compound, inclusive }]
 *       the rates in force on `day` for that consumption mode: per class, rows for the mode win
 *       over 'all' rows; delivery falls back to takeaway rows. The register's calc engine reads it.
 *   inForce(app, outletId, day)      every row in force that day (all modes)
 *   seed(app, outletId, rows, source, from)   create rows (outlet creation)
 */

const MODES = ['all', 'dine_in', 'takeaway', 'delivery'];
const INCLUSIVE = ['default', 'inclusive', 'exclusive'];

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}

function classesById(app) {
  const out = {};
  for (const c of u().findMany(app, 'tax_classes', '1=1', 'sort,code')) out[c.id] = c;
  return out;
}

function classRef(app, ref, name, create) {
  const util = u();
  const r = String(ref || '').trim();
  const rec = util.byId(app, 'tax_classes', r) || util.findOne(app, 'tax_classes', 'code = {:c}', { c: r });
  if (rec !== null) return rec;
  if (!create) throw util.fail(400, 'Unknown tax class "' + r + '". Run tax.classes, or give class_name to add it.', 'invalid_param', { param: 'class' });
  if (!/^[a-z][a-z0-9_]{1,39}$/.test(r)) throw util.fail(400, 'A tax class code is lower case letters, digits and _ (e.g. food_cold).', 'invalid_param', { param: 'class' });
  const c = util.newRecord(app, 'tax_classes');
  c.set('code', r);
  c.set('name', util.clip(util.squash(name || r.replace(/_/g, ' ').replace(/^./, (x) => x.toUpperCase())), 80));
  c.set('system', false);
  c.set('sort', 100 + util.count(app, 'SELECT COUNT(*) AS n FROM tax_classes'));
  app.save(c);
  return c;
}

function rateView(r, classes, day) {
  const c = classes[r.getString('class')];
  const from = r.getString('effective_from');
  const to = r.getString('effective_to');
  const inc = r.getString('inclusive');
  return {
    id: r.id,
    outlet: r.getString('outlet'),
    class: r.getString('class'),
    class_code: c ? c.getString('code') : '',
    class_name: c ? c.getString('name') : '',
    name: r.getString('name'),
    label: r.getString('label'),
    rate_bp: r.getFloat('rate_bp'),
    mode: r.getString('mode'),
    stack_order: r.getInt('stack_order'),
    compound: r.getBool('compound'),
    inclusive: inc === 'inclusive' ? true : inc === 'exclusive' ? false : null,
    effective_from: from,
    effective_to: to,
    source: r.getString('source'),
    in_force: day !== undefined ? (from === '' || from <= day) && (to === '' || to >= day) : undefined,
    upcoming: day !== undefined ? from !== '' && from > day : undefined,
  };
}

function rowsInForce(app, outletId, day) {
  return u().findMany(app, 'tax_rates', "outlet = {:o} && (effective_from = '' || effective_from <= {:d}) && (effective_to = '' || effective_to >= {:d})", 'stack_order,created', 0, { o: outletId, d: day });
}

function inForce(app, outletId, day) {
  const classes = classesById(app);
  return rowsInForce(app, outletId, day).map((r) => rateView(r, classes, day));
}

/** The rates for one consumption mode on a day (see the header). */
function ratesFor(app, outletId, day, mode) {
  const m = MODES.indexOf(mode) >= 0 && mode !== 'all' ? mode : 'dine_in';
  const classes = classesById(app);
  const rows = rowsInForce(app, outletId, day).map((r) => rateView(r, classes, day));
  const byClass = {};
  for (const r of rows) {
    if (byClass[r.class] === undefined) byClass[r.class] = [];
    byClass[r.class].push(r);
  }
  const out = [];
  for (const k of Object.keys(byClass)) {
    const list = byClass[k];
    let pick = list.filter((r) => r.mode === m);
    if (pick.length === 0 && m === 'delivery') pick = list.filter((r) => r.mode === 'takeaway');
    if (pick.length === 0) pick = list.filter((r) => r.mode === 'all');
    for (const r of pick) out.push(r);
  }
  out.sort((a, b) => a.stack_order - b.stack_order || (a.class_code < b.class_code ? -1 : 1));
  return out.map((r) => ({ id: r.id, class: r.class, class_code: r.class_code, name: r.name, label: r.label, rate_bp: r.rate_bp, mode: r.mode, stack_order: r.stack_order, compound: r.compound, inclusive: r.inclusive }));
}

/** Check one row of a rates list; returns plain values. */
function readRow(app, t, i) {
  const util = u();
  const at = 'rates[' + i + ']';
  if (!t || typeof t !== 'object') throw util.fail(400, at + ' must be an object.', 'invalid_param', { param: 'rates' });
  const cls = classRef(app, t.class || t.class_code, t.class_name, true);
  const name = util.squash(String(t.name || ''));
  if (name === '' || name.length > 80) throw util.fail(400, at + '.name is the tax name (e.g. Service tax).', 'invalid_param', { param: 'rates' });
  const rate = t.rate_bp;
  if (rate === null || rate === undefined) throw util.fail(400, at + ' (' + name + ') needs its rate_bp. A rate nobody gave is never filled in.', 'tax_rates_needed', { param: 'rates', row: i });
  if (typeof rate !== 'number' || !Number.isFinite(rate) || rate < 0 || rate > 100000 || Math.round(rate * 100) !== rate * 100) throw util.fail(400, at + '.rate_bp is basis points with at most two decimals (600 = 6.00%, 997.5 = 9.975%).', 'invalid_param', { param: 'rates' });
  const mode = t.mode === undefined || t.mode === '' ? 'all' : String(t.mode);
  if (MODES.indexOf(mode) < 0) throw util.fail(400, at + '.mode is one of ' + MODES.join(', ') + '.', 'invalid_param', { param: 'rates' });
  const order = t.stack_order === undefined ? 0 : t.stack_order;
  if (!Number.isInteger(order) || order < 0 || order > 99) throw util.fail(400, at + '.stack_order is 0 to 99.', 'invalid_param', { param: 'rates' });
  let inclusive = 'default';
  if (t.inclusive === true) inclusive = 'inclusive';
  else if (t.inclusive === false) inclusive = 'exclusive';
  else if (typeof t.inclusive === 'string' && INCLUSIVE.indexOf(t.inclusive) >= 0) inclusive = t.inclusive;
  const from = t.effective_from === undefined || t.effective_from === null ? '' : String(t.effective_from);
  const to = t.effective_to === undefined || t.effective_to === null ? '' : String(t.effective_to);
  if (from !== '' && !util.isDay(from)) throw util.fail(400, at + '.effective_from is YYYY-MM-DD.', 'invalid_param', { param: 'rates' });
  if (to !== '' && !util.isDay(to)) throw util.fail(400, at + '.effective_to is YYYY-MM-DD.', 'invalid_param', { param: 'rates' });
  if (from !== '' && to !== '' && to < from) throw util.fail(400, at + ' ends before it starts.', 'invalid_param', { param: 'rates' });
  return { id: t.id ? String(t.id) : '', class: cls.id, name: name, label: util.clip(util.squash(String(t.label || '')), 40), rate_bp: rate, mode: mode, stack_order: order, compound: t.compound === true, inclusive: inclusive, effective_from: from, effective_to: to };
}

function setRow(rec, v) {
  rec.set('class', v.class);
  rec.set('name', v.name);
  rec.set('label', v.label);
  rec.set('rate_bp', v.rate_bp);
  rec.set('mode', v.mode);
  rec.set('stack_order', v.stack_order);
  rec.set('compound', v.compound);
  rec.set('inclusive', v.inclusive);
  rec.set('effective_from', v.effective_from);
  rec.set('effective_to', v.effective_to);
}

function sameRate(rec, v) {
  return rec.getString('class') === v.class && rec.getString('name') === v.name && rec.getString('label') === v.label && rec.getFloat('rate_bp') === v.rate_bp && rec.getString('mode') === v.mode && rec.getInt('stack_order') === v.stack_order && rec.getBool('compound') === v.compound && (rec.getString('inclusive') || 'default') === v.inclusive;
}

/** Create rows for an outlet (outlet creation). A null rate is refused (readRow). */
function seed(app, outletId, rows, source, from) {
  let n = 0;
  (rows || []).forEach((t, i) => {
    const v = readRow(app, t, i);
    const rec = u().newRecord(app, 'tax_rates');
    rec.set('outlet', outletId);
    setRow(rec, v);
    if (v.effective_from === '' && from) rec.set('effective_from', from);
    rec.set('source', u().clip(source || 'manual', 40));
    app.save(rec);
    n++;
  });
  return n;
}

/* ------------------------------------------------------------------ ops */

function classesOp(ctx) {
  return u()
    .findMany(ctx.app, 'tax_classes', '1=1', 'sort,code')
    .map((c) => ({ id: c.id, code: c.getString('code'), name: c.getString('name'), system: c.getBool('system') }));
}

/** tax.list: the outlet's rates in force on the day (default the trading day), then the upcoming ones. */
function listOp(ctx, p) {
  const util = u();
  const outlet = L('lib_outlets').pick(ctx, util.str(p, 'outlet', ''));
  if (outlet === null) return [];
  const day = util.day(p, 'day', L('lib_outlets').today(ctx.app, outlet.id));
  const classes = classesById(ctx.app);
  return util
    .findMany(ctx.app, 'tax_rates', "outlet = {:o} && (effective_to = '' || effective_to >= {:d})", 'effective_from,stack_order,created', 0, { o: outlet.id, d: day })
    .map((r) => rateView(r, classes, day))
    .filter((r) => r.in_force || r.upcoming);
}

/**
 * tax.save: the outlet's rates from a day on (default today), as one list.
 * A row with an id keeps it: changed while it was already in force, the
 * old row ends the day before and a new row starts; otherwise it changes in
 * place. A row without an id is added. A current row left out ends the day
 * before (or is removed when it had not started yet).
 */
function saveOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const outlet = L('lib_outlets').ref(app, util.req(p, 'outlet'));
  L('lib_outlets').mustSee(ctx, outlet.id);
  const raw = util.list(p, 'rates');
  if (raw === undefined) throw util.fail(400, 'rates is required: the full list of the outlet\'s tax rates.', 'missing_param', { param: 'rates' });
  if (raw.length > 60) throw util.fail(400, 'At most 60 rates.', 'invalid_param', { param: 'rates' });
  const from = util.day(p, 'from', L('lib_outlets').today(app, outlet.id));
  const before = inForce(app, outlet.id, from);
  app.runInTransaction((tx) => {
    const rows = raw.map((t, i) => readRow(tx, t, i));
    const current = util.findMany(tx, 'tax_rates', "outlet = {:o} && (effective_to = '' || effective_to >= {:d})", '', 0, { o: outlet.id, d: from });
    const keep = {};
    const yesterday = util.dayAdd(from, -1);
    for (const v of rows) {
      if (v.id !== '') {
        const rec = current.filter((r) => r.id === v.id)[0];
        if (rec === undefined) throw util.fail(400, 'Rate ' + v.id + ' is not a current rate of this outlet.', 'invalid_param', { param: 'rates' });
        keep[rec.id] = true;
        const started = rec.getString('effective_from') !== '' && rec.getString('effective_from') < from;
        if (sameRate(rec, v)) {
          if (v.effective_to !== rec.getString('effective_to')) {
            rec.set('effective_to', v.effective_to);
            tx.save(rec);
          }
          continue;
        }
        if (started) {
          rec.set('effective_to', yesterday);
          tx.save(rec);
          const next = util.newRecord(tx, 'tax_rates');
          next.set('outlet', outlet.id);
          setRow(next, v);
          next.set('effective_from', v.effective_from !== '' && v.effective_from > from ? v.effective_from : from);
          next.set('source', 'manual');
          tx.save(next);
        } else {
          setRow(rec, v);
          if (v.effective_from === '') rec.set('effective_from', from);
          rec.set('source', 'manual');
          tx.save(rec);
        }
      } else {
        const rec = util.newRecord(tx, 'tax_rates');
        rec.set('outlet', outlet.id);
        setRow(rec, v);
        if (v.effective_from === '') rec.set('effective_from', from);
        rec.set('source', 'manual');
        tx.save(rec);
      }
    }
    for (const rec of current) {
      if (keep[rec.id]) continue;
      if (rec.getString('effective_from') !== '' && rec.getString('effective_from') < from) {
        rec.set('effective_to', yesterday);
        tx.save(rec);
      } else tx.delete(rec);
    }
    L('lib_audit').write(L('lib_auth').withApp(ctx, tx), { op: 'tax.save', collection: 'outlets', record: outlet.id, summary: 'Changed the tax rates of ' + outlet.getString('name') + ' from ' + from, before: before, after: inForce(tx, outlet.id, from) });
  });
  ctx.audited = true;
  return listOp(ctx, { outlet: outlet.id, day: from });
}

module.exports = { MODES: MODES, classRef: classRef, ratesFor: ratesFor, inForce: inForce, seed: seed, classesOp: classesOp, listOp: listOp, saveOp: saveOp };
