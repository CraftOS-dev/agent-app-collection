/// <reference path="../pb_data/types.d.ts" />
/**
 * Supplier invoices: a person uploads or photographs one (your AI agent is
 * asked to read it, job invoice_capture), your AI agent writes the lines it
 * read (invoices.read: matched to the supplier's items and the order, price
 * movers flagged against the last price), a person checks the match screen
 * and posts it (from your AI agent a proposal: cost changes are proposed).
 *
 * Posting: each matched line's price becomes the supplier item's price (a
 * price history row; a move of more than the stock settings' price_alert_bp
 * notifies the administrators). Stock cost follows: goods already received
 * against the order are revalued at the invoice price (a move of qty 0 with
 * the difference), goods not received yet are received at the invoice
 * price (receive: true, the default without an order). Dishes whose margin
 * drops by the stock settings' margin_drift_bp or more ask your AI agent for
 * a menu review when the owner switched `menu_review_on_margin` on.
 */

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}
function U() {
  return L('lib_stock_units');
}
function I() {
  return L('lib_stock_items');
}
function B() {
  return L('lib_stock_buy');
}

const AUTO_REVIEW = 'menu_review_on_margin';
const KINDS = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf'];

function invRef(ctx, ref) {
  const util = u();
  const r = util.byId(ctx.app, 'invoices', String(ref || '').trim());
  if (r === null) throw util.fail(404, 'No invoice ' + ref + '. Run invoices.list.', 'not_found', { param: 'invoice' });
  L('lib_outlets').mustSee(ctx, r.getString('outlet'));
  return r;
}

function summary(app, r) {
  const util = u();
  const sup = util.byId(app, 'suppliers', r.getString('supplier'));
  const po = util.byId(app, 'purchase_orders', r.getString('po'));
  const alerts = util.jsonOf(r, 'price_alerts', []) || [];
  return {
    id: r.id,
    outlet: r.getString('outlet'),
    supplier: r.getString('supplier'),
    supplier_name: sup !== null ? sup.getString('name') : '',
    po: r.getString('po'),
    po_number: po !== null ? po.getInt('number') : null,
    number: r.getString('number'),
    day: r.getString('day'),
    filename: r.getString('filename'),
    has_file: r.getString('file') !== '',
    total_minor: r.getInt('total_minor'),
    currency: r.getString('currency'),
    status: r.getString('status'),
    lines: (util.jsonOf(r, 'lines', []) || []).length,
    alerts: alerts.length,
    by_name: r.getString('by_name'),
    created: r.getString('created'),
    posted_at: r.getString('posted_at'),
  };
}

/** What an invoice line would do to the dishes that use its item (at the new price), for the match screen. */
function effects(app, r, alerts) {
  const C = L('lib_stock_cost');
  if (alerts.length === 0) return [];
  const outlet = r.getString('outlet');
  const cx = C.context(app, true);
  const rates = C.inclusiveRates(app, outlet);
  const cache = {};
  const dishes = {};
  for (const a of alerts) for (const d of L('lib_stock').dishesUsing(app, a.stock_item)) dishes[d] = true;
  const ids = Object.keys(dishes);
  if (ids.length === 0) return [];
  const before = {};
  for (const id of ids) before[id] = C.costOfItem(app, id, outlet, cx, rates, cache);
  for (const a of alerts) {
    const it = cx.items[a.stock_item];
    if (!it) continue;
    const ptc = a.pack_to_count > 0 ? a.pack_to_count : 1;
    it.cost_e4 = Math.round((a.new_minor * 10000) / ptc / ((it.yield_pct || 100) / 100));
  }
  cx.memo = {};
  return ids.map((id) => {
    const after = C.costOfItem(app, id, outlet, cx, rates, cache);
    return { item: id, name: before[id].name, cost_before_minor: before[id].cost_minor, cost_after_minor: after.cost_minor, margin_before_bp: before[id].margin_bp, margin_after_bp: after.margin_bp };
  });
}

function view(app, r) {
  const util = u();
  const out = summary(app, r);
  out.lines = util.jsonOf(r, 'lines', []) || [];
  out.price_alerts = util.jsonOf(r, 'price_alerts', []) || [];
  out.note = r.getString('note');
  out.posted_by = r.getString('posted_by');
  out.ask = L('lib_agent').view(r, 'invoice_capture');
  out.effects = r.getString('status') === 'posted' ? [] : effects(app, r, out.price_alerts);
  out.guide = r.getString('supplier') !== ''
    ? util.rows(app, 'SELECT si.id AS id, si.stock_item AS item, i.name AS item_name, i.count_unit AS unit, si.sku AS sku, si.name AS name, si.pack AS pack, si.pack_to_count AS pack_to_count, si.price_minor AS price_minor FROM supplier_items si JOIN stock_items i ON i.id = si.stock_item WHERE si.supplier = {:s} AND si.active = TRUE ORDER BY i.name', { id: '', item: '', item_name: '', unit: '', sku: '', name: '', pack: '', pack_to_count: -0, price_minor: 0 }, { s: r.getString('supplier') })
    : [];
  return out;
}

function listOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const outlet = L('lib_outlets').pick(ctx, util.str(p, 'outlet', ''));
  if (outlet === null) return { invoices: [] };
  const where = ['outlet = {:o}'];
  const bind = { o: outlet.id };
  const st = util.str(p, 'status', '');
  if (st === 'open') where.push("(status = 'waiting' || status = 'read' || status = 'matched' || status = 'disputed')");
  else if (st !== '') {
    where.push('status = {:s}');
    bind.s = st;
  }
  return { invoices: util.findMany(app, 'invoices', where.join(' && '), '-created', util.int(p, 'limit', 100, 1, 500), bind).map((r) => summary(app, r)) };
}

function getOp(ctx, p) {
  return view(ctx.app, invRef(ctx, u().req(p, 'invoice')));
}

function fileOp(ctx, p) {
  const r = invRef(ctx, u().req(p, 'invoice'));
  return L('lib_files').serve(ctx, r, 'file', r.getString('filename') || 'invoice', false);
}

/** invoices.upload: a photo or PDF of an invoice; from a person it asks your AI agent to read it (all or nothing). */
function uploadOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const o = L('lib_outlets').outletOf(ctx, p);
  const f = L('lib_files').fileParam(ctx, p, 'file', 'path');
  if (f === null) throw util.fail(400, 'Attach the invoice: a photo or a PDF.', 'missing_param', { param: 'file' });
  const name = String(f.originalName || f.name || '');
  if (KINDS.indexOf(L('lib_files').mimeOf(name)) < 0) throw util.fail(400, 'An invoice is a photo (JPEG, PNG, WebP, HEIC) or a PDF.', 'invalid_param', { param: 'file' });
  if (f.size > 26214400) throw util.fail(400, 'The file is too large (25 MB at most).', 'invalid_param', { param: 'file' });
  const r = util.newRecord(app, 'invoices');
  r.set('outlet', o.id);
  r.set('file', f);
  r.set('filename', util.clip(name.split(/[\\/]/).pop(), 200));
  r.set('status', 'waiting');
  r.set('currency', I().cur(app));
  r.set('lines', []);
  r.set('price_alerts', []);
  r.set('agent_asks', {});
  const sup = util.str(p, 'supplier', '');
  if (sup !== '') r.set('supplier', B().supplierRef(ctx, sup).id);
  const po = util.str(p, 'order', '');
  if (po !== '') {
    const por = B().poRef(ctx, po);
    r.set('po', por.id);
    r.set('supplier', por.getString('supplier'));
  }
  r.set('note', util.text(p, 'note', 1000, ''));
  r.set('by', ctx.isAgent ? 'agent' : ctx.memberId || ctx.staffId || '');
  r.set('by_name', util.clip(ctx.isAgent ? 'Your AI agent' : ctx.name || '', 160));
  app.save(r);
  if (!ctx.isAgent) {
    try {
      L('lib_agent').ask(ctx, r, 'invoice_capture', { note: r.getString('note'), defer: true });
    } catch (err) {
      app.delete(app.findRecordById('invoices', r.id));
      throw err;
    }
  }
  L('lib_audit').note(ctx, { collection: 'invoices', record: r.id, outlet: o.id, summary: 'Uploaded invoice ' + r.getString('filename') });
  return view(app, app.findRecordById('invoices', r.id));
}

/** Match lines to the supplier's items (by sku, else by name) and to the order's lines; then price alerts. */
function autoMatch(app, inv, lines) {
  const util = u();
  const sup = inv.getString('supplier');
  const links = sup !== '' ? util.rows(app, 'SELECT si.id AS id, si.stock_item AS item, si.sku AS sku, si.name AS name, i.name AS item_name, si.pack_to_count AS ptc FROM supplier_items si JOIN stock_items i ON i.id = si.stock_item WHERE si.supplier = {:s} AND si.active = TRUE', { id: '', item: '', sku: '', name: '', item_name: '', ptc: -0 }, { s: sup }) : [];
  for (const l of lines) {
    if (l.supplier_item) continue;
    const sku = String(l.sku || '').trim().toLowerCase();
    const nm = String(l.name || '').trim().toLowerCase();
    let hit = sku !== '' ? links.filter((x) => x.sku.toLowerCase() === sku)[0] : undefined;
    if (hit === undefined && nm !== '') hit = links.filter((x) => x.name.toLowerCase() === nm || x.item_name.toLowerCase() === nm)[0];
    if (hit !== undefined) {
      l.supplier_item = hit.id;
      l.stock_item = hit.item;
      if (!(l.pack_to_count > 0)) l.pack_to_count = hit.ptc;
    }
  }
  return lines;
}

function alertsOf(app, lines, bp) {
  const util = u();
  const out = [];
  for (const l of lines) {
    if (!l.supplier_item) continue;
    const link = util.byId(app, 'supplier_items', l.supplier_item);
    if (link === null) continue;
    const old = link.getInt('price_minor');
    if (old <= 0 || l.price_minor === old) continue;
    const change = Math.round(((l.price_minor - old) / old) * 10000);
    if (Math.abs(change) < bp) continue;
    const it = util.byId(app, 'stock_items', link.getString('stock_item'));
    out.push({ key: l.key, name: it !== null ? it.getString('name') : l.name, supplier_item: link.id, stock_item: link.getString('stock_item'), old_minor: old, new_minor: l.price_minor, change_bp: change, pack_to_count: link.getFloat('pack_to_count') });
  }
  return out;
}

function readLines(app, currency, raw) {
  const util = u();
  return raw.map((x, i) => {
    const at = 'lines[' + i + ']';
    if (!x || typeof x !== 'object') throw util.fail(400, at + ' is an object.', 'invalid_param', { param: 'lines' });
    const name = util.clip(util.squash(String(x.name || '')), 160);
    if (name === '') throw util.fail(400, at + '.name is the line as printed.', 'invalid_param', { param: 'lines' });
    const qty = Number(x.qty);
    if (!(qty >= 0)) throw util.fail(400, at + '.qty is the packs invoiced.', 'invalid_param', { param: 'lines' });
    let price = null;
    if (x.price_minor !== undefined && Number.isInteger(Number(x.price_minor))) price = Number(x.price_minor);
    else if (x.price !== undefined && x.price !== null && x.price !== '') price = L('lib_money').toMinor(String(x.price), currency, false);
    if (price === null) throw util.fail(400, at + '.price is the price per pack in ' + currency + ' (e.g. 30.00).', 'invalid_amount', { param: 'lines' });
    return {
      key: String(x.key || '') || util.token(8).toLowerCase().replace(/[^a-z0-9]/g, 'x'),
      name: name,
      sku: util.clip(String(x.sku || ''), 60),
      qty: U().q(qty),
      pack: util.clip(util.squash(String(x.pack || '')), 60),
      price_minor: price,
      amount_minor: Math.round(qty * price),
      supplier_item: String(x.supplier_item || ''),
      stock_item: String(x.stock_item || ''),
      pack_to_count: Number(x.pack_to_count) > 0 ? Number(x.pack_to_count) : 0,
    };
  });
}

function bpSetting(app) {
  return L('lib_stock').settings(app).getInt('price_alert_bp');
}

/** invoices.read: what your AI agent read from the file (lines, number, day, supplier, total); matched and checked at once. */
function readOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const r = invRef(ctx, util.req(p, 'invoice'));
  if (r.getString('status') === 'posted') throw util.fail(409, 'This invoice is posted already.', 'posted');
  const before = { lines: util.jsonOf(r, 'lines', []), status: r.getString('status'), number: r.getString('number'), day: r.getString('day'), supplier: r.getString('supplier'), po: r.getString('po'), total_minor: r.getInt('total_minor'), price_alerts: util.jsonOf(r, 'price_alerts', []) };
  const sup = util.str(p, 'supplier', '');
  if (sup !== '') r.set('supplier', B().supplierRef(ctx, sup).id);
  const po = util.str(p, 'order', '');
  if (po !== '') {
    const por = B().poRef(ctx, po);
    r.set('po', por.id);
    r.set('supplier', por.getString('supplier'));
  }
  const num = util.text(p, 'number', 60, undefined);
  if (num !== undefined) r.set('number', num);
  const d = util.day(p, 'day', '');
  if (d !== '') r.set('day', d);
  const raw = util.list(p, 'lines');
  const currency = r.getString('currency') || I().cur(app);
  if (raw !== undefined) {
    const lines = autoMatch(app, r, readLines(app, currency, raw));
    r.set('lines', lines);
    r.set('price_alerts', alertsOf(app, lines, bpSetting(app)));
    const tot = util.money(p, 'total', currency);
    r.set('total_minor', tot !== null ? tot : lines.reduce((a, l) => a + l.amount_minor, 0));
  }
  const lines = util.jsonOf(r, 'lines', []) || [];
  r.set('status', lines.length > 0 && lines.every((l) => l.supplier_item) ? 'matched' : 'read');
  app.save(r);
  L('lib_agent').end(app, r, 'invoice_capture', 'done', 'Read ' + lines.length + ' lines');
  L('lib_audit').note(ctx, { collection: 'invoices', record: r.id, outlet: r.getString('outlet'), summary: 'Invoice ' + (r.getString('number') || r.getString('filename')) + ' read: ' + lines.length + ' lines' });
  return Object.assign(summary(app, app.findRecordById('invoices', r.id)), { undo: { collection: 'invoices', id: r.id, before: before } });
}

/** invoices.match: tie lines to supplier items (or stock items, linking them to the supplier), and set the supplier or order. */
function matchOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const r = invRef(ctx, util.req(p, 'invoice'));
  if (r.getString('status') === 'posted') throw util.fail(409, 'This invoice is posted already.', 'posted');
  const before = { lines: util.jsonOf(r, 'lines', []), status: r.getString('status'), supplier: r.getString('supplier'), po: r.getString('po'), price_alerts: util.jsonOf(r, 'price_alerts', []) };
  const sup = util.str(p, 'supplier', '');
  if (sup !== '') r.set('supplier', B().supplierRef(ctx, sup).id);
  const po = util.str(p, 'order', '');
  if (po !== '') {
    const por = B().poRef(ctx, po);
    r.set('po', por.id);
    r.set('supplier', por.getString('supplier'));
  }
  const lines = util.jsonOf(r, 'lines', []) || [];
  const raw = util.list(p, 'lines') || [];
  for (const x of raw) {
    const l = lines.filter((y) => y.key === String((x && x.key) || ''))[0];
    if (l === undefined) throw util.fail(400, 'lines: ' + String(x && x.key) + ' is not a line of this invoice.', 'invalid_param', { param: 'lines' });
    if (x.supplier_item) {
      const link = util.byId(app, 'supplier_items', String(x.supplier_item));
      if (link === null) throw util.fail(400, 'No supplier item ' + x.supplier_item + '.', 'invalid_param', { param: 'lines' });
      l.supplier_item = link.id;
      l.stock_item = link.getString('stock_item');
      l.pack_to_count = link.getFloat('pack_to_count');
    } else if (x.item) {
      if (r.getString('supplier') === '') throw util.fail(409, 'Set the supplier first.', 'no_supplier');
      const it = I().itemRef(ctx, String(x.item), 'lines');
      const params = { pack: l.pack || undefined };
      if (Number(x.pack_qty) > 0) {
        params.pack_qty = Number(x.pack_qty);
        if (x.pack_unit) params.pack_unit = String(x.pack_unit);
      }
      const res = B().linkSupplier(ctx, it, r.getString('supplier'), params, I().cur(app));
      if (res.created && res.link.getInt('price_minor') === 0) {
        res.link.set('price_minor', l.price_minor);
        app.save(res.link);
      }
      l.supplier_item = res.link.id;
      l.stock_item = it.id;
      l.pack_to_count = res.link.getFloat('pack_to_count');
    } else if (x.clear === true) {
      l.supplier_item = '';
      l.stock_item = '';
    }
  }
  r.set('lines', autoMatch(app, r, lines));
  r.set('price_alerts', alertsOf(app, lines, bpSetting(app)));
  if (r.getString('status') !== 'disputed') r.set('status', lines.length > 0 && lines.every((l) => l.supplier_item) ? 'matched' : 'read');
  app.save(r);
  L('lib_audit').note(ctx, { collection: 'invoices', record: r.id, outlet: r.getString('outlet'), summary: 'Matched invoice ' + (r.getString('number') || r.getString('filename')) });
  return Object.assign(summary(app, app.findRecordById('invoices', r.id)), { undo: { collection: 'invoices', id: r.id, before: before } });
}

/** Received in stock per item against an order (count units) and the price it came in at (e4 per count unit). */
function receivedOf(app, poId) {
  const util = u();
  const res = {};
  for (const rc of util.findMany(app, 'receipts_in', 'po = {:p}', '', 0, { p: poId })) {
    for (const m of L('lib_stock_ledger').movesOf(app, 'receipts_in', rc.id, 'receive')) {
      const k = m.getString('item');
      if (res[k] === undefined) res[k] = { qty: 0, value_e4: 0 };
      res[k].qty += m.getFloat('qty');
      res[k].value_e4 += m.getFloat('qty') * m.getInt('unit_cost_e4');
    }
  }
  return res;
}

/** invoices.post: prices and stock cost from a checked invoice (see the header). */
function postOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const C = L('lib_stock_cost');
  const r = invRef(ctx, util.req(p, 'invoice'));
  if (r.getString('status') === 'posted') throw util.fail(409, 'This invoice is posted already.', 'posted');
  const lines = util.jsonOf(r, 'lines', []) || [];
  if (lines.length === 0) throw util.fail(409, 'The invoice has no lines yet.', 'no_lines');
  const unmatched = lines.filter((l) => !l.supplier_item);
  if (unmatched.length > 0) throw util.fail(409, 'Match every line first: ' + unmatched.map((l) => l.name).join(', ') + '.', 'unmatched', { lines: unmatched.map((l) => l.key) });
  const outlet = r.getString('outlet');
  const poId = r.getString('po');
  const receive = util.bool(p, 'receive', poId === '');
  // Dish margins before, for the drift check.
  const touched = {};
  for (const l of lines) touched[l.stock_item] = true;
  const dishes = {};
  for (const sid of Object.keys(touched)) for (const d of L('lib_stock').dishesUsing(app, sid)) dishes[d] = true;
  const rates = C.inclusiveRates(app, outlet);
  const before = {};
  const cx0 = C.context(app, true);
  for (const d of Object.keys(dishes)) before[d] = C.costOfItem(app, d, outlet, cx0, rates, {});
  const alerts = alertsOf(app, lines, bpSetting(app));
  const got = poId !== '' ? receivedOf(app, poId) : {};
  const words = [];
  app.runInTransaction((tx) => {
    const moves = [];
    for (const l of lines) {
      const link = tx.findRecordById('supplier_items', l.supplier_item);
      const it = tx.findRecordById('stock_items', l.stock_item);
      const ptc = Number(l.pack_to_count) > 0 ? Number(l.pack_to_count) : link.getFloat('pack_to_count') > 0 ? link.getFloat('pack_to_count') : 1;
      const yp = it.getFloat('yield_pct') > 0 ? it.getFloat('yield_pct') / 100 : 1;
      const unitE4 = Math.round((l.price_minor * 10000) / ptc / yp);
      if (link.getInt('price_minor') !== l.price_minor) {
        const bp = B().setPrice(tx, link, l.price_minor, 'invoice', r.id);
        words.push(it.getString('name') + ' ' + (bp >= 0 ? '+' : '') + (bp / 100).toFixed(1) + '%');
      }
      const rec = got[l.stock_item];
      if (rec !== undefined && rec.qty > 0) {
        // Revalue what came in at the order price to the invoice price.
        const was = rec.value_e4 / rec.qty;
        const delta = Math.round(((unitE4 - was) * rec.qty) / 10000);
        if (delta !== 0) moves.push({ item: it.id, outlet: outlet, kind: 'adjust', qty: 0, value_minor: delta, ref_collection: 'invoices', ref_id: r.id, ref_line: l.key, key: 'inv:' + r.id + ':' + l.key, reason: 'Invoice price', reval_e4: unitE4 - was, reval_qty: rec.qty });
      } else if (receive && l.qty > 0) {
        moves.push({ item: it.id, outlet: outlet, kind: 'receive', qty: l.qty * ptc * yp, unit_cost_e4: unitE4, ref_collection: 'invoices', ref_id: r.id, ref_line: l.key, key: 'inv:' + r.id + ':' + l.key, reason: 'Invoice ' + (r.getString('number') || '') });
      }
    }
    // A revaluation moves the item's cost by the difference spread over all stock on hand.
    for (const m of moves) {
      if (m.kind !== 'adjust') continue;
      const it = tx.findRecordById('stock_items', m.item);
      const total = util.one(tx, 'SELECT COALESCE(SUM(qty), 0) AS n FROM stock_levels WHERE item = {:i}', { n: -0 }, { i: m.item });
      const on = total !== null ? total.n : 0;
      m.value_minor = Math.round((m.reval_e4 * Math.min(m.reval_qty, Math.max(on, 0))) / 10000);
      if (on > 0) {
        const next = Math.max(0, Math.round(it.getInt('cost_e4') + (m.reval_e4 * Math.min(m.reval_qty, on)) / on));
        it.set('cost_e4', next);
        it.set('cost_minor', Math.round(next / 10000));
        tx.save(it);
      }
    }
    L('lib_stock_ledger').post(
      tx,
      moves.map((m) => {
        const c = Object.assign({}, m);
        delete c.reval_e4;
        delete c.reval_qty;
        return c;
      }),
      { staff: I().who(ctx) },
    );
    const fresh = tx.findRecordById('invoices', r.id);
    fresh.set('status', 'posted');
    fresh.set('posted_at', util.nowIso());
    fresh.set('posted_by', I().who(ctx));
    fresh.set('price_alerts', alerts);
    tx.save(fresh);
  });
  if (alerts.length > 0) {
    L('lib_notify').toAdmins(app, { kind: 'price_alert', title: 'Price movers on an invoice: ' + alerts.map((a) => a.name + ' ' + (a.change_bp >= 0 ? '+' : '') + (a.change_bp / 100).toFixed(1) + '%').join(', '), link: '#/stock/invoices/' + r.id, ref: 'invoice:' + r.id });
  }
  // Margin drift after the invoice: ask for a menu review (switch, off by default).
  const drift = L('lib_stock').settings(app).getInt('margin_drift_bp');
  const reviews = [];
  if (Object.keys(dishes).length > 0 && L('lib_agent').automatic(app, AUTO_REVIEW)) {
    const cx1 = C.context(app, true);
    for (const d of Object.keys(dishes)) {
      const a = C.costOfItem(app, d, outlet, cx1, rates, {});
      const b = before[d];
      if (a.margin_bp === null || b.margin_bp === null || b.margin_bp - a.margin_bp < drift) continue;
      const mi = app.findRecordById('menu_items', d);
      try {
        const res = L('lib_agent').ask(app, mi, 'menu_review', { source: AUTO_REVIEW, defer: true, note: 'Margin at ' + outlet + ' moved from ' + (b.margin_bp / 100).toFixed(1) + '% to ' + (a.margin_bp / 100).toFixed(1) + '% after invoice ' + (r.getString('number') || r.id) + '.' });
        if (res.asked === true || res.waiting === true) reviews.push(d);
      } catch (err) {
        console.error('[ro] menu review ask failed:', err);
      }
    }
  }
  L('lib_audit').note(ctx, { collection: 'invoices', record: r.id, outlet: outlet, summary: 'Posted invoice ' + (r.getString('number') || r.getString('filename')) + (words.length > 0 ? ': ' + words.join(', ') : '') });
  return Object.assign(view(app, app.findRecordById('invoices', r.id)), { reviews: reviews });
}

function previewPost(ctx, p) {
  const r = u().byId(ctx.app, 'invoices', String(p.invoice || ''));
  if (r === null) return { label: 'Post an invoice' };
  const alerts = u().jsonOf(r, 'price_alerts', []) || [];
  return { label: 'Post invoice ' + (r.getString('number') || r.getString('filename')), target: 'invoices:' + r.id, fields: alerts.map((a) => ({ name: a.name, before: L('lib_money').format(a.old_minor, r.getString('currency')), after: L('lib_money').format(a.new_minor, r.getString('currency')) })), risk: alerts.length > 0 ? 'medium' : 'low' };
}

function disputeOp(ctx, p) {
  const util = u();
  const r = invRef(ctx, util.req(p, 'invoice'));
  if (r.getString('status') === 'posted') throw util.fail(409, 'This invoice is posted already.', 'posted');
  r.set('status', 'disputed');
  const note = util.text(p, 'note', 1000, '');
  if (note !== '') r.set('note', note);
  ctx.app.save(r);
  L('lib_audit').note(ctx, { collection: 'invoices', record: r.id, outlet: r.getString('outlet'), summary: 'Disputed invoice ' + (r.getString('number') || r.getString('filename')) });
  return view(ctx.app, r);
}

/** invoices.fail: your AI agent could not read the file (the reason shows on the invoice). */
function failOp(ctx, p) {
  const util = u();
  const r = invRef(ctx, util.req(p, 'invoice'));
  if (r.getString('status') === 'posted') throw util.fail(409, 'This invoice is posted already.', 'posted');
  const reason = util.squash(util.text(p, 'reason', 1000, ''));
  if (reason === '') throw util.fail(400, 'reason is required.', 'missing_param', { param: 'reason' });
  r.set('status', 'failed');
  r.set('note', reason);
  ctx.app.save(r);
  L('lib_agent').end(ctx.app, r, 'invoice_capture', 'failed', reason);
  L('lib_audit').note(ctx, { collection: 'invoices', record: r.id, outlet: r.getString('outlet'), summary: 'Could not read invoice ' + r.getString('filename') });
  return view(ctx.app, ctx.app.findRecordById('invoices', r.id));
}

module.exports = { AUTO_REVIEW: AUTO_REVIEW, listOp: listOp, getOp: getOp, fileOp: fileOp, uploadOp: uploadOp, readOp: readOp, matchOp: matchOp, postOp: postOp, previewPost: previewPost, disputeOp: disputeOp, failOp: failOp, summary: summary };
