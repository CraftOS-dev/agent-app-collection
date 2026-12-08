/// <reference path="../pb_data/types.d.ts" />
/**
 * Stock figures: the overview (stock value trend, reorder list, price
 * movers, open work), actual versus theoretical variance between two
 * counts, menu engineering, and Home's FOOD COST and PRICE MOVERS.
 *
 * Variance (Restaurant365's food variance, "not intended to tie back
 * perfectly": it ranks what to fix). Over the period between two posted
 * counts, per item from the ledger:
 *   theoretical = what sales and prep should have used (sale, return, prep_use)
 *   waste       = what was logged as thrown away (explained)
 *   variance    = what the closing count found missing beyond that (count and
 *                 adjust moves; positive is a loss)
 *   actual      = theoretical + waste + variance
 * Each item's variance is capped by its category's cap (basis points of
 * its theoretical cost, stock settings variance_caps, '*' for the rest):
 * what is left after the cap ranks the top and bottom 15.
 *
 * Menu engineering (Kasavana and Smith, per category): popularity is an
 * item's share of the category's units sold against 70% of 1/n (n items
 * offered); profitability is its contribution margin (net price less plate
 * cost) against the category's average weighted by units.
 * Stars: popular and profitable; Plowhorses: popular, low margin; Puzzles:
 * profitable, not popular; Dogs: neither.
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

const TOP = 15;

/* -------------------------------------------------------------- overview */

/** Stock value at the end of each of the last `days` trading days (from today's value and the moves since). */
function valueTrend(app, outletId, days) {
  const util = u();
  const today = L('lib_outlets').today(app, outletId);
  const from = util.dayAdd(today, -(days - 1));
  const now = util.one(app, 'SELECT CAST(COALESCE(SUM(l.qty * i.cost_e4), 0) / 10000 AS INTEGER) AS v FROM stock_levels l JOIN stock_items i ON i.id = l.item WHERE l.outlet = {:o}', { v: 0 }, { o: outletId });
  const byDay = {};
  for (const r of util.rows(app, 'SELECT day, CAST(COALESCE(SUM(cost_minor), 0) AS INTEGER) AS v FROM stock_moves WHERE outlet = {:o} AND day > {:f} GROUP BY day', { day: '', v: 0 }, { o: outletId, f: from })) byDay[r.day] = r.v;
  const out = [];
  let v = now !== null ? now.v : 0;
  for (let d = today; d >= from; d = util.dayAdd(d, -1)) {
    out.push({ day: d, value_minor: v });
    v -= byDay[d] || 0;
  }
  out.reverse();
  return out;
}

/** Supplier price changes of the last 30 days, the biggest first (the latest change per supplier item). */
function movers(app, limit) {
  const util = u();
  const since = new Date(Date.now() - 30 * 86400000).toISOString().replace('T', ' ');
  const rows = util.rows(app, 'SELECT ph.supplier_item AS link, ph.stock_item AS item, i.name AS name, i.count_unit AS unit, s.name AS supplier, ph.price_minor AS price_minor, ph.prev_minor AS prev_minor, ph.change_bp AS change_bp, ph.pack_to_count AS pack_to_count, ph.at AS at FROM price_history ph JOIN stock_items i ON i.id = ph.stock_item LEFT JOIN suppliers s ON s.id = ph.supplier WHERE ph.at >= {:s} AND ph.prev_minor > 0 ORDER BY ph.at DESC', { link: '', item: '', name: '', unit: '', supplier: '', price_minor: 0, prev_minor: 0, change_bp: 0, pack_to_count: -0, at: '' }, { s: since });
  const seen = {};
  const out = [];
  for (const r of rows) {
    if (seen[r.link]) continue;
    seen[r.link] = true;
    if (r.change_bp !== 0) out.push(r);
  }
  out.sort((a, b) => Math.abs(b.change_bp) - Math.abs(a.change_bp));
  return out.slice(0, limit || 8);
}

/** stock.overview: one read for the Stock place's first screen. */
function overviewOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const o = L('lib_outlets').pick(ctx, util.str(p, 'outlet', ''));
  const cur = I().cur(app);
  const items = util.count(app, 'SELECT COUNT(*) AS n FROM stock_items WHERE active = TRUE', {});
  if (o === null) return { outlet: '', currency: cur, items: items, value_minor: 0, trend: [], reorder: [], movers: [], counts: { open: [], last: null }, orders: {}, invoices: {}, below: 0 };
  const days = util.int(p, 'days', 30, 7, 180);
  const trend = valueTrend(app, o.id, days);
  const reorder = L('lib_stock_buy').reorder(app, o.id);
  const status = {};
  for (const r of util.rows(app, 'SELECT status, COUNT(*) AS n FROM purchase_orders WHERE outlet = {:o} GROUP BY status', { status: '', n: 0 }, { o: o.id })) status[r.status] = r.n;
  const inv = {};
  for (const r of util.rows(app, 'SELECT status, COUNT(*) AS n FROM invoices WHERE outlet = {:o} GROUP BY status', { status: '', n: 0 }, { o: o.id })) inv[r.status] = r.n;
  const open = util.findMany(app, 'counts', "outlet = {:o} && status = 'open'", '-created', 5, { o: o.id }).map((r) => ({ id: r.id, name: r.getString('name'), created: r.getString('created') }));
  const last = util.findOne(app, 'counts', "outlet = {:o} && status = 'done'", { o: o.id });
  const lastDone = last !== null ? util.findMany(app, 'counts', "outlet = {:o} && status = 'done'", '-done_at', 1, { o: o.id })[0] : null;
  const xfers = util.count(app, "SELECT COUNT(*) AS n FROM transfers WHERE to_outlet = {:o} AND status = 'sent'", { o: o.id });
  return {
    outlet: o.id,
    currency: cur,
    items: items,
    value_minor: trend.length > 0 ? trend[trend.length - 1].value_minor : 0,
    trend: trend,
    reorder: reorder,
    below: reorder.reduce((a, g) => a + g.lines.length, 0),
    movers: movers(app, 8),
    counts: { open: open, last: lastDone ? { id: lastDone.id, name: lastDone.getString('name'), done_at: lastDone.getString('done_at') } : null },
    orders: { draft: status.draft || 0, approved: status.approved || 0, sent: status.sent || 0, partial: status.partial || 0 },
    invoices: { waiting: inv.waiting || 0, read: inv.read || 0, matched: inv.matched || 0, disputed: inv.disputed || 0 },
    transfers_in: xfers,
  };
}

/* -------------------------------------------------------------- variance */

function capOf(caps, category) {
  if (typeof caps[category] === 'number') return caps[category];
  return typeof caps['*'] === 'number' ? caps['*'] : 0;
}

function doneCounts(app, outletId) {
  return u().findMany(app, 'counts', "outlet = {:o} && status = 'done'", 'done_at', 0, { o: outletId });
}

/** Net sales (before tax) between two instants at an outlet (training left out, refunds before tax taken off). */
function salesBetween(app, outletId, a, b) {
  const util = u();
  const s = util.one(app, 'SELECT CAST(COALESCE(SUM(net_minor), 0) AS INTEGER) AS v FROM sales WHERE outlet = {:o} AND training = FALSE AND closed_at > {:a} AND closed_at <= {:b}', { v: 0 }, { o: outletId, a: a, b: b });
  const r = util.one(app, "SELECT CAST(COALESCE(SUM(amount_minor - tax_minor - tips_minor), 0) AS INTEGER) AS v FROM refunds WHERE outlet = {:o} AND training = FALSE AND kind != 'reopen' AND at > {:a} AND at <= {:b}", { v: 0 }, { o: outletId, a: a, b: b });
  return (s !== null ? s.v : 0) - (r !== null ? r.v : 0);
}

/** The variance of a period: per item and per category (see the header). */
function variance(app, outletId, fromRec, toRec, show) {
  const util = u();
  const a = fromRec !== null ? fromRec.getString('done_at') : '2000-01-01 00:00:00.000Z';
  const b = toRec !== null ? toRec.getString('done_at') : util.nowIso().replace('T', ' ');
  const caps = util.jsonOf(L('lib_stock').settings(app), 'variance_caps', { '*': 200 }) || { '*': 200 };
  const rows = util.rows(app, "SELECT m.item AS item, m.kind AS kind, COALESCE(SUM(m.qty), 0) AS q, CAST(COALESCE(SUM(m.cost_minor), 0) AS INTEGER) AS v FROM stock_moves m WHERE m.outlet = {:o} AND m.at > {:a} AND m.at <= {:b} AND NOT (m.kind = 'adjust' AND m.qty = 0) GROUP BY m.item, m.kind", { item: '', kind: '', q: -0, v: 0 }, { o: outletId, a: a, b: b });
  const per = {};
  for (const r of rows) {
    if (per[r.item] === undefined) per[r.item] = { theo_qty: 0, theo_minor: 0, waste_qty: 0, waste_minor: 0, var_qty: 0, var_minor: 0, in_qty: 0, in_minor: 0 };
    const x = per[r.item];
    if (r.kind === 'sale' || r.kind === 'return' || r.kind === 'prep_use') {
      x.theo_qty -= r.q;
      x.theo_minor -= r.v;
    } else if (r.kind === 'waste') {
      x.waste_qty -= r.q;
      x.waste_minor -= r.v;
    } else if (r.kind === 'count' || r.kind === 'adjust') {
      x.var_qty -= r.q;
      x.var_minor -= r.v;
    } else {
      x.in_qty += r.q;
      x.in_minor += r.v;
    }
  }
  const opening = {};
  const closing = {};
  if (fromRec !== null) for (const l of util.jsonOf(fromRec, 'lines', []) || []) if (l.counted !== null && l.counted !== undefined) opening[l.stock_item] = l.counted;
  if (toRec !== null) for (const l of util.jsonOf(toRec, 'lines', []) || []) if (l.counted !== null && l.counted !== undefined) closing[l.stock_item] = l.counted;
  const ids = {};
  for (const k of Object.keys(per)) ids[k] = true;
  if (show === 'counted' || show === 'all') for (const k of Object.keys(closing)) ids[k] = true;
  const items = [];
  const meta = {};
  for (const r of util.rows(app, 'SELECT id, name, category, count_unit FROM stock_items', { id: '', name: '', category: '', count_unit: '' })) meta[r.id] = r;
  for (const id of Object.keys(ids)) {
    const m = meta[id];
    if (m === undefined) continue;
    if (show === 'counted' && closing[id] === undefined) continue;
    const x = per[id] || { theo_qty: 0, theo_minor: 0, waste_qty: 0, waste_minor: 0, var_qty: 0, var_minor: 0, in_qty: 0, in_minor: 0 };
    const cap = capOf(caps, m.category);
    const capMinor = Math.round((Math.abs(x.theo_minor) * cap) / 10000);
    const after = x.var_minor > 0 ? Math.max(0, x.var_minor - capMinor) : -Math.max(0, -x.var_minor - capMinor);
    items.push({
      item: id,
      name: m.name,
      category: m.category,
      unit: m.count_unit,
      opening: opening[id] !== undefined ? opening[id] : null,
      closing: closing[id] !== undefined ? closing[id] : null,
      received_qty: U().q(x.in_qty),
      theo_qty: U().q(x.theo_qty),
      waste_qty: U().q(x.waste_qty),
      var_qty: U().q(x.var_qty),
      actual_qty: U().q(x.theo_qty + x.waste_qty + x.var_qty),
      theo_minor: x.theo_minor,
      waste_minor: x.waste_minor,
      var_minor: x.var_minor,
      actual_minor: x.theo_minor + x.waste_minor + x.var_minor,
      cap_bp: cap,
      cap_minor: capMinor,
      var_after_cap_minor: after,
      var_pct_bp: x.theo_minor !== 0 ? Math.round((x.var_minor / Math.abs(x.theo_minor)) * 10000) : null,
    });
  }
  items.sort((p1, p2) => p2.var_after_cap_minor - p1.var_after_cap_minor || (p1.name < p2.name ? -1 : 1));
  const cats = {};
  for (const it of items) {
    const k = it.category || '';
    if (cats[k] === undefined) cats[k] = { category: k, theo_minor: 0, waste_minor: 0, var_minor: 0, var_after_cap_minor: 0, actual_minor: 0, cap_bp: capOf(caps, k), items: 0 };
    const c = cats[k];
    c.theo_minor += it.theo_minor;
    c.waste_minor += it.waste_minor;
    c.var_minor += it.var_minor;
    c.var_after_cap_minor += it.var_after_cap_minor;
    c.actual_minor += it.actual_minor;
    c.items++;
  }
  const categories = Object.keys(cats)
    .map((k) => cats[k])
    .sort((x, y) => y.actual_minor - x.actual_minor);
  const sales = salesBetween(app, outletId, a, b);
  const sum = (k) => items.reduce((acc, it) => acc + it[k], 0);
  const totals = { theo_minor: sum('theo_minor'), waste_minor: sum('waste_minor'), var_minor: sum('var_minor'), var_after_cap_minor: sum('var_after_cap_minor'), actual_minor: sum('actual_minor'), sales_minor: sales };
  totals.theo_bp = sales > 0 ? Math.round((totals.theo_minor / sales) * 10000) : null;
  totals.actual_bp = sales > 0 ? Math.round((totals.actual_minor / sales) * 10000) : null;
  for (const c of categories) {
    c.theo_bp = sales > 0 ? Math.round((c.theo_minor / sales) * 10000) : null;
    c.actual_bp = sales > 0 ? Math.round((c.actual_minor / sales) * 10000) : null;
  }
  const losses = items.filter((x) => x.var_after_cap_minor > 0).slice(0, TOP);
  const gains = items
    .filter((x) => x.var_after_cap_minor < 0)
    .sort((x, y) => x.var_after_cap_minor - y.var_after_cap_minor)
    .slice(0, TOP);
  return { from: a, to: b, totals: totals, categories: categories, items: items, top: losses, bottom: gains };
}

function countBrief(r) {
  return r === null ? null : { id: r.id, name: r.getString('name'), done_at: r.getString('done_at'), day: r.getString('day') };
}

/** variance.report: actual against theoretical between two counts (default: the last two posted counts). */
function varianceOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const o = L('lib_outlets').pick(ctx, util.str(p, 'outlet', ''));
  const cur = I().cur(app);
  if (o === null) return { outlet: '', currency: cur, counts: [], from_count: null, to_count: null, ready: false };
  const done = doneCounts(app, o.id);
  const pickCount = (ref) => {
    const r = util.byId(app, 'counts', ref);
    if (r === null || r.getString('outlet') !== o.id || r.getString('status') !== 'done') throw util.fail(400, 'Not a posted count of this outlet: ' + ref + '.', 'invalid_param', { param: 'to_count' });
    return r;
  };
  const toRef = util.str(p, 'to_count', '');
  const toRec = toRef !== '' ? pickCount(toRef) : done.length > 0 ? done[done.length - 1] : null;
  const fromRef = util.str(p, 'from_count', '');
  let fromRec = null;
  if (fromRef !== '') fromRec = pickCount(fromRef);
  else if (toRec !== null) {
    const before = done.filter((r) => r.getString('done_at') < toRec.getString('done_at'));
    fromRec = before.length > 0 ? before[before.length - 1] : null;
  }
  const out = { outlet: o.id, currency: cur, counts: done.map(countBrief).reverse(), from_count: countBrief(fromRec), to_count: countBrief(toRec), ready: toRec !== null };
  if (toRec === null) return out;
  const show = util.oneOf(p, 'show', ['transactions', 'counted', 'all'], 'transactions');
  return Object.assign(out, variance(app, o.id, fromRec, toRec, show), { show: show });
}

/* ------------------------------------------------------- menu engineering */

function salesByItem(app, outletId, from, to) {
  const util = u();
  const out = {};
  for (const r of util.rows(app, "SELECT json_extract(j.value, '$.item') AS item, COALESCE(SUM(json_extract(j.value, '$.qty')), 0) AS qty, CAST(COALESCE(SUM(json_extract(j.value, '$.net')), 0) AS INTEGER) AS net FROM sales s, json_each(s.lines) j WHERE s.outlet = {:o} AND s.day >= {:f} AND s.day <= {:t} AND s.training = FALSE AND s.id NOT IN (SELECT sale FROM refunds WHERE kind = 'reopen') GROUP BY item", { item: '', qty: -0, net: 0 }, { o: outletId, f: from, t: to })) {
    if (r.item) out[r.item] = { qty: r.qty, net: r.net };
  }
  return out;
}

/** engineering.report: the menu engineering matrix per category over a period (default the last 30 days). */
function engineeringOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const C = L('lib_stock_cost');
  const M = L('lib_menu');
  const o = L('lib_outlets').pick(ctx, util.str(p, 'outlet', ''));
  const cur = I().cur(app);
  if (o === null) return { outlet: '', currency: cur, categories: [] };
  const today = L('lib_outlets').today(app, o.id);
  const to = util.day(p, 'to', '') || today;
  const from = util.day(p, 'from', '') || util.dayAdd(to, -29);
  const sold = salesByItem(app, o.id, from, to);
  const cx = C.context(app, true);
  const rates = C.inclusiveRates(app, o.id);
  const cache = {};
  const cats = {};
  for (const c of M.categoriesAll(app)) cats[c.id] = c;
  const only = util.str(p, 'category', '');
  const offered = M.itemsWhere(app, "status = 'live'", {}).filter((it) => M.soldAt(it, o.id) || sold[it.id] !== undefined);
  const extra = Object.keys(sold).filter((id) => !offered.some((it) => it.id === id));
  for (const id of extra) {
    const it = M.itemById(app, id);
    if (it !== null) offered.push(it);
  }
  const groups = {};
  for (const it of offered) {
    if (only !== '' && it.category !== only) continue;
    const k = it.category;
    if (groups[k] === undefined) groups[k] = [];
    const c = C.costOfItem(app, it.id, o.id, cx, rates, cache);
    const s = sold[it.id] || { qty: 0, net: 0 };
    const price = s.qty > 0 ? Math.round(s.net / s.qty) : c.net_minor;
    const cm = c.cost_minor !== null && price !== null ? price - c.cost_minor : null;
    const mrec = util.byId(app, 'menu_items', it.id);
    groups[k].push({ item: it.id, name: it.name, qty: U().q(s.qty), net_minor: s.net, price_minor: price, cost_minor: c.cost_minor, cm_minor: cm, known: c.known, recipe: c.recipe, ask: mrec !== null ? L('lib_agent').view(mrec, 'menu_review') : null });
  }
  const categories = [];
  for (const k of Object.keys(groups)) {
    const list = groups[k];
    const n = list.length;
    const total = list.reduce((a, x) => a + x.qty, 0);
    const threshold = n > 0 ? 0.7 / n : 0;
    const withCm = list.filter((x) => x.cm_minor !== null);
    const units = withCm.reduce((a, x) => a + x.qty, 0);
    const avg = withCm.length === 0 ? null : units > 0 ? Math.round(withCm.reduce((a, x) => a + x.cm_minor * x.qty, 0) / units) : Math.round(withCm.reduce((a, x) => a + x.cm_minor, 0) / withCm.length);
    for (const x of list) {
      x.mix_bp = total > 0 ? Math.round((x.qty / total) * 10000) : 0;
      const pop = total > 0 && x.qty / total >= threshold;
      x.popular = pop;
      x.profitable = x.cm_minor !== null && avg !== null ? x.cm_minor >= avg : null;
      x.class = x.cm_minor === null || avg === null ? null : pop && x.profitable ? 'star' : pop ? 'plowhorse' : x.profitable ? 'puzzle' : 'dog';
      x.total_cm_minor = x.cm_minor !== null ? Math.round(x.cm_minor * x.qty) : null;
    }
    list.sort((a, b) => b.qty - a.qty || (a.name < b.name ? -1 : 1));
    categories.push({ category: k, name: cats[k] ? cats[k].name : '', sort: cats[k] ? cats[k].sort : 0, items_offered: n, units: U().q(total), threshold_bp: Math.round(threshold * 10000), avg_cm_minor: avg, items: list, counts: { star: list.filter((x) => x.class === 'star').length, plowhorse: list.filter((x) => x.class === 'plowhorse').length, puzzle: list.filter((x) => x.class === 'puzzle').length, dog: list.filter((x) => x.class === 'dog').length, unknown: list.filter((x) => x.class === null).length } });
  }
  categories.sort((a, b) => a.sort - b.sort || (a.name < b.name ? -1 : 1));
  return { outlet: o.id, currency: cur, from: from, to: to, categories: categories };
}

/** engineering.ask: ask your AI agent to review one dish (price, recipe, place on the menu); one ask at a time. */
function askOp(ctx, p) {
  const util = u();
  const mi = L('lib_menu_items').itemRef(ctx, util.req(p, 'item'));
  const o = L('lib_outlets').outletOf(ctx, p);
  const rec = ctx.app.findRecordById('menu_items', mi.id);
  const note = util.squash(util.text(p, 'note', 1000, ''));
  const r = L('lib_agent').ask(ctx, rec, 'menu_review', { note: 'Outlet ' + o.getString('name') + ' (' + o.id + ')' + (note !== '' ? ': ' + note : ''), outlet: o.id, defer: true });
  L('lib_audit').note(ctx, { collection: 'menu_items', record: mi.id, summary: 'Asked your AI agent to review ' + mi.name });
  return { ask: L('lib_agent').view(ctx.app.findRecordById('menu_items', mi.id), 'menu_review'), already: r.open === true };
}

/** engineering.note: your AI agent's review of a dish (shown on the matrix; price changes go through items.change). */
function noteOp(ctx, p) {
  const util = u();
  const mi = L('lib_menu_items').itemRef(ctx, util.req(p, 'item'));
  const note = util.squash(util.text(p, 'note', 2000, ''));
  if (note === '') throw util.fail(400, 'note is required.', 'missing_param', { param: 'note' });
  const rec = ctx.app.findRecordById('menu_items', mi.id);
  const ended = L('lib_agent').end(ctx.app, rec, 'menu_review', 'done', note);
  if (!ended) {
    const a = util.jsonOf(rec, 'agent_asks', {}) || {};
    a.menu_review = Object.assign({}, a.menu_review || {}, { result: util.clip(note, 2000), ended_at: (a.menu_review && a.menu_review.ended_at) || util.nowIso(), outcome: 'done' });
    rec.set('agent_asks', a);
    ctx.app.save(rec);
  }
  L('lib_audit').note(ctx, { collection: 'menu_items', record: mi.id, summary: 'Review of ' + mi.name });
  return { item: mi.id, ask: L('lib_agent').view(ctx.app.findRecordById('menu_items', mi.id), 'menu_review') };
}

/* ------------------------------------------------------------------ home */

/** stock.home: FOOD COST (theoretical since the last count, actual over the last counted period) and PRICE MOVERS. */
function homeOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const o = L('lib_outlets').pick(ctx, util.str(p, 'outlet', ''));
  const cur = I().cur(app);
  const out = { outlet: o !== null ? o.id : '', currency: cur, items: util.count(app, 'SELECT COUNT(*) AS n FROM stock_items WHERE active = TRUE', {}), food_cost: null, movers: movers(app, 5) };
  if (o === null) return out;
  const done = doneCounts(app, o.id);
  const last = done.length > 0 ? done[done.length - 1] : null;
  const a = last !== null ? last.getString('done_at') : '2000-01-01 00:00:00.000Z';
  const b = util.nowIso().replace('T', ' ');
  const theo = util.one(app, "SELECT CAST(COALESCE(SUM(cost_minor), 0) AS INTEGER) AS v FROM stock_moves WHERE outlet = {:o} AND at > {:a} AND kind IN ('sale', 'return')", { v: 0 }, { o: o.id, a: a });
  const theoMinor = theo !== null ? -theo.v : 0;
  const sales = salesBetween(app, o.id, a, b);
  let actual = null;
  if (done.length >= 2) {
    const v = variance(app, o.id, done[done.length - 2], last, 'transactions');
    actual = { from: v.from, to: v.to, actual_bp: v.totals.actual_bp, theo_bp: v.totals.theo_bp, var_minor: v.totals.var_minor, waste_minor: v.totals.waste_minor };
  }
  out.food_cost = { since: last !== null ? last.getString('done_at') : '', sales_minor: sales, theo_minor: theoMinor, theo_bp: sales > 0 ? Math.round((theoMinor / sales) * 10000) : null, last_period: actual, has_data: theoMinor > 0 || actual !== null };
  return out;
}

module.exports = { valueTrend: valueTrend, movers: movers, overviewOp: overviewOp, variance: variance, varianceOp: varianceOp, engineeringOp: engineeringOp, askOp: askOp, noteOp: noteOp, homeOp: homeOp, salesBetween: salesBetween };
