/// <reference path="../pb_data/types.d.ts" />
/**
 * Stock contracts other modules call (phase3-contract.md section 1) and the
 * stock module's event subscribers (events_stock.js).
 *
 *   onSale(app, sale, ctx?)        depletion inside the sale's close: recipes x sold
 *                                  qty (set-meal parts too), one move per sale line
 *                                  and stock item (key sale:<sale>:<line>:<item>,
 *                                  unique), so a repeated close never doubles
 *   costOf(app, menuItemId, outletId) -> { cost_minor, margin_bp, known, missing }
 *   allergensOf(app, menuItemId) -> [codes]  (roll-up from the dish's recipe)
 *   onHand(app, outletId, stockItemId) -> qty
 *
 * Subscribers: check.closed (depletion), check.reopened (the sale's moves
 * are reversed; the close that follows depletes again), sale.refunded (the
 * refunded lines go back to stock when the refund's reason is one the owner
 * listed in the stock settings, `refund_return`).
 *
 * After moves: an item that first crosses under its reorder point asks your
 * AI agent to draft an order for its supplier when the owner switched
 * `order_draft_below_par` on (once while that ask is open; stored inside the
 * transaction, sent by the kernel's minute job); an item that runs out 86s
 * the live dishes using it at that outlet when its own auto86 switch is on.
 */

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}

const AUTO_ORDER = 'order_draft_below_par';

/** The stock settings row. */
function settings(app) {
  const r = u().findOne(app, 'stock_settings', '1=1', {});
  if (r !== null) return r;
  const s = u().newRecord(app, 'stock_settings');
  s.set('price_alert_bp', 500);
  s.set('margin_drift_bp', 300);
  s.set('variance_caps', { '*': 200 });
  s.set('refund_return', []);
  s.set('refund_unopened_back', true);
  app.save(s);
  return s;
}

function sysCtx(app, ctx, name) {
  return Object.assign({}, ctx || { device: null, member: null, staff: null, outlets: [] }, { app: app, isAgent: false, actor: 'system', name: name || 'Restaurant OS', auditInfo: null, audited: true });
}

/* ------------------------------------------------------------ depletion */

/** Set-meal parts of the sold lines: { lineKey: [{ item, qty }] }. */
function partsOf(app, keys) {
  const util = u();
  const out = {};
  for (let i = 0; i < keys.length; i += 50) {
    const part = keys.slice(i, i + 50);
    const bind = {};
    const marks = part.map((k, j) => {
      bind['k' + j] = k;
      return '{:k' + j + '}';
    });
    for (const r of util.rows(app, 'SELECT id, parts, mods FROM check_lines WHERE id IN (' + marks.join(',') + ')', { id: '', parts: '', mods: '' }, bind)) {
      const list = L('lib_stock_cost').parse(r.parts, []);
      const mods = L('lib_stock_cost').parse(r.mods, []);
      out[r.id] = {
        parts: (Array.isArray(list) ? list : []).filter((p) => p && p.item).map((p) => ({ item: String(p.item), qty: Number(p.qty) > 0 ? Number(p.qty) : 1 })),
        // Options chosen on the line that are not set-meal parts (those deplete through their item).
        options: (Array.isArray(mods) ? mods : []).filter((m) => m && m.option && !m.item).map((m) => ({ option: String(m.option), qty: Number(m.qty) > 0 ? Number(m.qty) : 1 })),
      };
    }
  }
  return out;
}

/**
 * Depletion of one sale (inside its close). sale: the sale view of
 * check.closed ({ id, outlet, day, training, closed_at, staff_name, lines:
 * [{ key, item, name, qty }] }). Live recipes only.
 */
function onSale(app, sale, ctx) {
  if (!sale || sale.training === true) return { moves: 0, skipped: 0 };
  const C = L('lib_stock_cost');
  const cx = C.context(app, false);
  const lines = Array.isArray(sale.lines) ? sale.lines : [];
  const parts = partsOf(
    app,
    lines.map((l) => l.key).filter((k) => !!k),
  );
  // What chosen modifier options take from stock (lib_stock_options): one query for the sale.
  const optIds = [];
  for (const k of Object.keys(parts)) for (const o of parts[k].options) optIds.push(o.option);
  const uses = optIds.length > 0 ? L('lib_stock_options').usesOf(app, optIds) : {};
  const moves = [];
  for (const ln of lines) {
    const qty = Number(ln.qty) || 0;
    if (qty <= 0 || !ln.item) continue;
    const acc = {};
    const r = cx.forItem(ln.item);
    if (r !== null && r.status === 'live') C.explode(cx, r, qty / (r.yield_qty > 0 ? r.yield_qty : 1), acc);
    const info = parts[ln.key] || { parts: [], options: [] };
    for (const p of info.parts) {
      const pr = cx.forItem(p.item);
      if (pr !== null && pr.status === 'live') C.explode(cx, pr, (qty * p.qty) / (pr.yield_qty > 0 ? pr.yield_qty : 1), acc);
    }
    for (const o of info.options) {
      const use = uses[o.option];
      if (use === undefined) continue;
      if (use.stock_item !== '') {
        const it = cx.item(use.stock_item);
        const c = it !== null ? L('lib_stock_units').toCount(it, use.qty, use.unit || it.count_unit) : null;
        if (c !== null && c > 0) acc[use.stock_item] = (acc[use.stock_item] || 0) + c * qty * o.qty;
      } else {
        const sub = cx.recipe(use.recipe);
        if (sub !== null && sub.status === 'live') C.explode(cx, sub, use.qty * qty * o.qty, acc);
      }
    }
    for (const sid of Object.keys(acc)) {
      if (!(acc[sid] > 0)) continue;
      moves.push({ item: sid, outlet: sale.outlet, kind: 'sale', qty: -acc[sid], ref_collection: 'sales', ref_id: sale.id, ref_line: ln.key, key: 'sale:' + sale.id + ':' + ln.key + ':' + sid, reason: ln.name || '' });
    }
  }
  if (moves.length === 0) return { moves: 0, skipped: 0 };
  const res = L('lib_stock_ledger').post(app, moves, { staff: sale.staff_name || '', at: sale.closed_at || undefined, day: sale.day || undefined });
  after(app, ctx, res);
  return { moves: res.moves.length, skipped: res.skipped };
}

/** What follows moves: automatic order drafts and auto-86 (both behind switches, both off by default). */
function after(app, ctx, res) {
  if (res.crossed.length > 0) {
    const c = sysCtx(app, ctx, ctx && ctx.name ? ctx.name : 'Restaurant OS');
    for (const x of res.crossed) L('lib_events').emit(c, 'stock.low', { item: x.item, outlet: x.outlet, qty: x.qty, reorder_at: x.reorder_at });
    askOrders(app, res.crossed);
  }
  if (res.zeroed.length > 0) autoEightySix(app, ctx, res.zeroed);
}

/** The preferred supplier of a stock item (else any active one), or ''. */
function supplierOf(app, itemId) {
  const r = u().one(app, 'SELECT si.supplier AS s FROM supplier_items si JOIN suppliers s ON s.id = si.supplier WHERE si.stock_item = {:i} AND si.active = TRUE AND s.active = TRUE ORDER BY si.preferred DESC, si.created LIMIT 1', { s: '' }, { i: itemId });
  return r === null ? '' : r.s;
}

function askOrders(app, crossed) {
  if (!L('lib_agent').automatic(app, AUTO_ORDER)) return 0;
  const util = u();
  const by = {};
  for (const c of crossed) {
    const s = supplierOf(app, c.item);
    if (s === '') continue;
    if (by[s] === undefined) by[s] = [];
    by[s].push(c);
  }
  let n = 0;
  for (const sid of Object.keys(by)) {
    const sup = util.byId(app, 'suppliers', sid);
    if (sup === null) continue;
    const names = by[sid].map((c) => {
      const it = util.byId(app, 'stock_items', c.item);
      return (it !== null ? it.getString('name') : c.item) + ' at outlet ' + c.outlet;
    });
    const r = L('lib_agent').ask(app, sup, 'order_draft', { source: AUTO_ORDER, later: true, note: 'Under the reorder point: ' + names.join(', '), outlet: by[sid].length > 0 ? by[sid][0].outlet : '' });
    if (r.waiting === true || r.asked === true) n++;
  }
  return n;
}

/** Live dishes whose live recipe uses a stock item (directly or through a base sub-recipe). */
function dishesUsing(app, stockId) {
  const util = u();
  const C = L('lib_stock_cost');
  const cx = C.context(app, true);
  const out = [];
  for (const k of Object.keys(cx.recipes)) {
    const r = cx.recipes[k];
    if (!r.item || r.status !== 'live') continue;
    const acc = C.explode(cx, r, 1, {});
    if (acc[stockId] > 0) out.push(r.item);
  }
  if (out.length === 0) return [];
  return out.filter((id) => {
    const m = util.one(app, "SELECT id FROM menu_items WHERE id = {:id} AND status = 'live'", { id: '' }, { id: id });
    return m !== null;
  });
}

function autoEightySix(app, ctx, zeroed) {
  const util = u();
  let n = 0;
  for (const z of zeroed) {
    const it = util.byId(app, 'stock_items', z.item);
    if (it === null || !it.getBool('auto86')) continue;
    for (const dish of dishesUsing(app, z.item)) {
      const open = util.one(app, "SELECT id FROM eighty_six WHERE outlet = {:o} AND item = {:i} AND (ended_at = '' OR ended_at IS NULL) LIMIT 1", { id: '' }, { o: z.outlet, i: dish });
      if (open !== null) continue;
      L('lib_menu_86').setOp(sysCtx(app, ctx, 'Restaurant OS (stock at zero)'), { outlet: z.outlet, item: dish, back: 'manual', reason: 'Out of stock: ' + it.getString('name') });
      n++;
    }
  }
  return n;
}

/* ---------------------------------------------------------- subscribers */

function onCheckClosed(ctx, payload) {
  return onSale(ctx.app, payload && payload.sale, ctx);
}

/** A paid check opened again: its sale is reversed, so are its depletion moves. */
function onReopened(ctx, payload) {
  const saleId = payload && typeof payload.sale === 'string' ? payload.sale : payload && payload.sale && payload.sale.id;
  if (!saleId) return { reversed: 0 };
  const recs = L('lib_stock_ledger').movesOf(ctx.app, 'sales', saleId, 'sale');
  const res = L('lib_stock_ledger').reverse(ctx.app, recs, { reason: 'Check reopened' });
  return { reversed: res.moves.length };
}

/** The reason code of a refund (its stored label matched exactly against the refund reason codes). */
function refundReasonCode(app, label) {
  if (!label) return '';
  const r = L('lib_approve')
    .reasonsOf(app, 'refund')
    .filter((x) => x.label === label)[0];
  return r === undefined ? '' : r.code;
}

/**
 * Money back on a sale: when the refund's reason is listed in the stock
 * settings, its lines (or everything left, for a full refund) go back to
 * stock in the share refunded. One move per refund, line and item (key
 * refund:<refund>:<line>:<item>).
 */
function onRefunded(ctx, payload) {
  const app = ctx.app;
  const util = u();
  const rf = payload && payload.refund;
  const sale = payload && payload.sale;
  if (!rf || !sale || rf.training === true || (rf.kind !== 'lines' && rf.kind !== 'full')) return { returned: 0 };
  // The person's choice per line (the refund dialog's "Back to stock"), else the stock settings' refund reasons.
  const chosen = payload && Array.isArray(payload.back_to_stock) ? payload.back_to_stock.map(String) : null;
  if (chosen === null) {
    const listed = util.jsonOf(settings(app), 'refund_return', []) || [];
    const code = refundReasonCode(app, rf.reason);
    if (code === '' || listed.indexOf(code) < 0) return { returned: 0, reason: code };
  } else if (chosen.length === 0) return { returned: 0 };
  const moves = L('lib_stock_ledger').movesOf(app, 'sales', sale.id, 'sale').filter((m) => chosen === null || chosen.indexOf(m.getString('ref_line')) >= 0);
  if (moves.length === 0) return { returned: 0 };
  const sold = {};
  for (const l of util.jsonOf(app.findRecordById('sales', sale.id), 'lines', []) || []) sold[l.key] = l;
  const share = {};
  if (rf.kind === 'full') {
    // Everything not returned yet.
    const back = {};
    for (const m of util.findMany(app, 'stock_moves', "ref_collection = 'refunds' && kind = 'return' && reason = {:s}", '', 0, { s: 'sale ' + sale.id })) back[m.getString('ref_line') + ':' + m.getString('item')] = (back[m.getString('ref_line') + ':' + m.getString('item')] || 0) + m.getFloat('qty');
    for (const m of moves) {
      const k = m.getString('ref_line') + ':' + m.getString('item');
      share[k] = { qty: Math.max(0, -m.getFloat('qty') - (back[k] || 0)), line: m.getString('ref_line'), item: m.getString('item') };
    }
  } else {
    const byLine = {};
    for (const x of rf.lines || []) byLine[x.key] = Number(x.qty) || 0;
    for (const m of moves) {
      const line = m.getString('ref_line');
      const q = byLine[line];
      const s = sold[line];
      if (!q || !s || !(s.qty > 0)) continue;
      share[line + ':' + m.getString('item')] = { qty: (-m.getFloat('qty') * q) / s.qty, line: line, item: m.getString('item') };
    }
  }
  const list = [];
  for (const k of Object.keys(share)) {
    const x = share[k];
    if (!(x.qty > 0)) continue;
    list.push({ item: x.item, outlet: sale.outlet, kind: 'return', qty: x.qty, ref_collection: 'refunds', ref_id: rf.id, ref_line: x.line, key: 'refund:' + rf.id + ':' + x.line + ':' + x.item, reason: 'sale ' + sale.id });
  }
  const res = L('lib_stock_ledger').post(app, list, { staff: rf.staff_name || '' });
  return { returned: res.moves.length };
}

/* ---------------------------------------------------------- housekeeping */

/** Cron (nightly): every level's value at the item's current cost (plain code, never a trigger). */
function revalueLevels(app) {
  u().exec(app, 'UPDATE stock_levels SET value_minor = CAST(ROUND(qty * COALESCE((SELECT cost_e4 FROM stock_items WHERE stock_items.id = stock_levels.item), 0) / 10000.0) AS INTEGER)', {});
  return true;
}

/* ------------------------------------------------------------ contracts */

function costOf(app, menuItemId, outletId) {
  const c = L('lib_stock_cost').costOfItem(app, menuItemId, outletId);
  return { cost_minor: c.cost_minor, margin_bp: c.margin_bp, known: c.known, missing: c.missing.map((m) => m.name || m.stock_item), price_minor: c.price_minor, net_minor: c.net_minor, recipe: c.recipe, status: c.status };
}

function allergensOf(app, menuItemId) {
  const C = L('lib_stock_cost');
  const cx = C.context(app, false);
  const r = cx.forItem(menuItemId);
  if (r === null) return [];
  return C.recipeCost(cx, r).allergens;
}

function onHand(app, outletId, stockItemId) {
  return L('lib_stock_ledger').onHand(app, outletId, stockItemId);
}

module.exports = { AUTO_ORDER: AUTO_ORDER, revalueLevels: revalueLevels, settings: settings, sysCtx: sysCtx, onSale: onSale, after: after, supplierOf: supplierOf, askOrders: askOrders, dishesUsing: dishesUsing, onCheckClosed: onCheckClosed, onReopened: onReopened, onRefunded: onRefunded, refundReasonCode: refundReasonCode, costOf: costOf, allergensOf: allergensOf, onHand: onHand };
