/// <reference path="../pb_data/types.d.ts" />
/**
 * Recipe costing (the engine every screen and the depletion share).
 *
 * A recipe is a dish (item: a menu item; yield_qty portions), a prep item
 * made in house and stocked (stock_item; yield_qty in yield_unit of that
 * item), or a base sub-recipe that is not stocked (neither; yield_qty in
 * yield_unit). Lines: [{ stock_item?, recipe?, name?, qty, unit, yield_pct?,
 * note? }].
 *
 * Two yields (Craftable, xtraCHEF):
 *   - the item's yield_pct is trim on receipt: it raises the unit cost (100
 *     lb bought for 100 at 90% puts 90 lb in stock at 1.11 a lb);
 *   - a line's yield_pct is prep loss at that step: the raw quantity needed
 *     is qty / yield (cost follows the raw quantity);
 *   - the recipe's cooking_yield_pct changes weight only (raw 10 kg cooks to
 *     8 kg at 80%), never cost: a prep batch with no yield_qty yields the
 *     summed line weight or volume times it.
 *
 * Costing works with partial data: a line without a cost, without a stock
 * item (a name only) or whose unit does not convert is listed in `missing`
 * with the reason and counts as zero; `known` is false until none is left.
 * A stocked prep item costs what its own recipe costs per count unit (live
 * roll-up), else its moving-average cost.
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

const ITEM_SHAPE = { id: '', name: '', kind: '', category: '', count_unit: '', units: '', density_g_per_ml: -0, yield_pct: -0, cost_e4: 0, allergens: '', active: false, storage: '', shelf: 0, par: '' };
const RECIPE_SHAPE = { id: '', item: '', stock_item: '', name: '', kind: '', yield_qty: -0, yield_unit: '', cooking_yield_pct: -0, lines: '', status: '', agent_made: false, note: '', updated: '', cost_e4: 0 };

function parse(text, dflt) {
  if (text === '' || text === null || text === undefined) return dflt;
  try {
    const v = JSON.parse(text);
    return v === null ? dflt : v;
  } catch {
    return dflt;
  }
}

function itemOf(r) {
  return {
    id: r.id,
    name: r.name,
    kind: r.kind,
    category: r.category,
    count_unit: r.count_unit,
    units: parse(r.units, []),
    density_g_per_ml: r.density_g_per_ml,
    yield_pct: r.yield_pct > 0 ? r.yield_pct : 100,
    cost_e4: r.cost_e4,
    allergens: parse(r.allergens, []),
    active: r.active,
    storage: r.storage,
    shelf: r.shelf,
    par: parse(r.par, {}),
  };
}

function recipeOf(r) {
  return {
    id: r.id,
    item: r.item,
    stock_item: r.stock_item,
    name: r.name,
    kind: r.kind,
    yield_qty: r.yield_qty,
    yield_unit: r.yield_unit,
    cooking_yield_pct: r.cooking_yield_pct > 0 ? r.cooking_yield_pct : 100,
    lines: parse(r.lines, []),
    status: r.status,
    agent_made: r.agent_made,
    note: r.note,
    updated: r.updated,
  };
}

/**
 * A costing context: items and recipes loaded on demand and memoised (one
 * query per record the first time). preload: true loads everything at once
 * (lists and reports).
 */
function context(app, preload) {
  const util = u();
  const cx = { app: app, items: {}, recipes: {}, byItem: {}, byStock: {}, memo: {}, all: preload === true };
  const cols = Object.keys(ITEM_SHAPE).join(', ');
  const rcols = Object.keys(RECIPE_SHAPE).join(', ');
  if (preload === true) {
    for (const r of util.rows(app, 'SELECT ' + cols + ' FROM stock_items', ITEM_SHAPE)) cx.items[r.id] = itemOf(r);
    for (const r of util.rows(app, 'SELECT ' + rcols + ' FROM recipes', RECIPE_SHAPE)) {
      const x = recipeOf(r);
      cx.recipes[x.id] = x;
      if (x.item !== '') cx.byItem[x.item] = x.id;
      if (x.stock_item !== '') cx.byStock[x.stock_item] = x.id;
    }
  }
  cx.item = (id) => {
    if (!id) return null;
    if (cx.items[id] !== undefined) return cx.items[id];
    if (cx.all) return null;
    const r = util.one(app, 'SELECT ' + cols + ' FROM stock_items WHERE id = {:id}', ITEM_SHAPE, { id: id });
    cx.items[id] = r === null ? null : itemOf(r);
    return cx.items[id];
  };
  const keep = (r) => {
    if (r === null) return null;
    const x = recipeOf(r);
    cx.recipes[x.id] = x;
    if (x.item !== '') cx.byItem[x.item] = x.id;
    if (x.stock_item !== '') cx.byStock[x.stock_item] = x.id;
    return x;
  };
  cx.recipe = (id) => {
    if (!id) return null;
    if (cx.recipes[id] !== undefined) return cx.recipes[id];
    if (cx.all) return null;
    const x = keep(util.one(app, 'SELECT ' + rcols + ' FROM recipes WHERE id = {:id}', RECIPE_SHAPE, { id: id }));
    if (x === null) cx.recipes[id] = null;
    return x;
  };
  const none = {};
  cx.forItem = (menuItemId) => {
    if (cx.byItem[menuItemId] !== undefined) return cx.recipes[cx.byItem[menuItemId]];
    if (cx.all || none['i' + menuItemId]) return null;
    const x = keep(util.one(app, 'SELECT ' + rcols + ' FROM recipes WHERE item = {:id}', RECIPE_SHAPE, { id: menuItemId }));
    if (x === null) none['i' + menuItemId] = true;
    return x;
  };
  cx.forStock = (stockId) => {
    if (cx.byStock[stockId] !== undefined) return cx.recipes[cx.byStock[stockId]];
    if (cx.all || none['s' + stockId]) return null;
    const x = keep(util.one(app, 'SELECT ' + rcols + ' FROM recipes WHERE stock_item = {:id}', RECIPE_SHAPE, { id: stockId }));
    if (x === null) none['s' + stockId] = true;
    return x;
  };
  return cx;
}

/** The yield of a recipe in an item's count units (a prep recipe), or null. */
function yieldCount(cx, r) {
  if (!r.stock_item) return null;
  const it = cx.item(r.stock_item);
  if (it === null) return null;
  const y = yieldQty(cx, r);
  if (!(y > 0)) return null;
  const c = U().toCount(it, y, r.yield_unit || it.count_unit);
  return c !== null && c > 0 ? c : null;
}

/** A recipe's yield in its yield unit: yield_qty, else (prep and base) the summed line amount times the cooking yield. */
function yieldQty(cx, r) {
  if (r.yield_qty > 0) return r.yield_qty;
  if (r.kind === 'dish') return 1;
  const unit = r.yield_unit;
  if (!U().isStd(unit)) return 0;
  let sum = 0;
  for (const ln of r.lines) {
    const it = ln.stock_item ? cx.item(ln.stock_item) : null;
    if (it === null) return 0;
    const c = U().toCount(it, ln.qty, ln.unit);
    if (c === null) return 0;
    const f = U().factor(it, unit);
    if (f === null || !(f > 0)) return 0;
    sum += c / f;
  }
  return sum * (r.cooking_yield_pct / 100);
}

/** Cost per count unit of a stock item (e4), with how it is known. */
function unitCost(cx, itemId, seen) {
  const it = cx.item(itemId);
  if (it === null) return { e4: 0, known: false, from: 'none', allergens: [] };
  if (it.kind === 'prep') {
    const r = cx.forStock(itemId);
    if (r !== null && !seen[r.id]) {
      const rc = recipeCost(cx, r, seen);
      const y = yieldCount(cx, r);
      if (y !== null && rc.total_e4 > 0) return { e4: rc.total_e4 / y, known: rc.known, from: 'recipe', allergens: union(it.allergens, rc.allergens) };
      if (y !== null) return { e4: it.cost_e4, known: it.cost_e4 > 0, from: it.cost_e4 > 0 ? 'average' : 'none', allergens: union(it.allergens, rc.allergens) };
    }
  }
  return { e4: it.cost_e4, known: it.cost_e4 > 0, from: it.cost_e4 > 0 ? 'average' : 'none', allergens: it.allergens };
}

function union(a, b) {
  const out = (a || []).slice();
  for (const x of b || []) if (out.indexOf(x) < 0) out.push(x);
  return out;
}

/** qty in a base recipe's yield unit, or null. */
function inYield(sub, qty, unit) {
  const a = U().norm(unit);
  const b = U().norm(sub.yield_unit);
  if (a === '' || a === b) return Number(qty);
  const k = U().between(a, b, 0);
  return k === null ? null : Number(qty) * k;
}

/**
 * The cost of one recipe (its whole yield): { total_e4, known, lines, missing,
 * allergens }. lines carry { index, stock_item, recipe, name, qty, unit,
 * qty_count, count_unit, unit_cost_e4, cost_e4, known, problem }.
 */
function recipeCost(cx, r, seenIn) {
  if (cx.memo[r.id] !== undefined && r.id) return cx.memo[r.id];
  const seen = Object.assign({}, seenIn || {});
  if (r.id) seen[r.id] = true;
  const out = { total_e4: 0, known: true, lines: [], missing: [], allergens: [] };
  r.lines.forEach((ln, i) => {
    const row = { index: i, stock_item: ln.stock_item || '', recipe: ln.recipe || '', name: String(ln.name || ''), qty: Number(ln.qty) || 0, unit: U().norm(ln.unit), yield_pct: Number(ln.yield_pct) > 0 && Number(ln.yield_pct) < 100 ? Number(ln.yield_pct) : 100, note: String(ln.note || ''), qty_count: null, count_unit: '', unit_cost_e4: 0, cost_e4: 0, known: false, problem: '' };
    let stockId = row.stock_item;
    let sub = null;
    if (stockId === '' && row.recipe !== '') {
      sub = cx.recipe(row.recipe);
      if (sub === null) row.problem = 'gone';
      else if (sub.stock_item) stockId = sub.stock_item;
    }
    if (stockId !== '') {
      const it = cx.item(stockId);
      if (it === null) row.problem = 'gone';
      else {
        row.stock_item = stockId;
        row.name = it.name;
        row.count_unit = it.count_unit;
        const c = U().toCount(it, row.qty, row.unit || it.count_unit);
        if (c === null) row.problem = 'no_conversion';
        else {
          row.qty_count = U().q(c / (row.yield_pct / 100));
          const uc = unitCost(cx, stockId, seen);
          row.unit_cost_e4 = uc.e4;
          row.cost_e4 = row.qty_count * uc.e4;
          row.known = uc.known;
          if (!uc.known) row.problem = 'no_cost';
          out.allergens = union(out.allergens, uc.allergens);
        }
      }
    } else if (sub !== null) {
      row.name = sub.name;
      if (seen[sub.id]) row.problem = 'loop';
      else {
        const sc = recipeCost(cx, sub, seen);
        const q = inYield(sub, row.qty, row.unit || sub.yield_unit);
        const y = yieldQty(cx, sub);
        out.allergens = union(out.allergens, sc.allergens);
        if (q === null || !(y > 0)) row.problem = 'no_conversion';
        else {
          row.qty_count = U().q(q / (row.yield_pct / 100));
          row.count_unit = sub.yield_unit;
          row.unit_cost_e4 = sc.total_e4 / y;
          row.cost_e4 = row.qty_count * row.unit_cost_e4;
          row.known = sc.known;
          if (!sc.known) row.problem = 'no_cost';
        }
      }
    } else if (row.problem === '') row.problem = 'not_in_stock';
    if (!row.known) {
      out.known = false;
      out.missing.push({ index: i, name: row.name, stock_item: row.stock_item, problem: row.problem });
    }
    out.total_e4 += row.cost_e4;
    out.lines.push(row);
  });
  if (r.lines.length === 0) out.known = false;
  if (r.id) cx.memo[r.id] = out;
  return out;
}

/* ------------------------------------------------------------- prices */

/** Inclusive tax rate (bp) per tax class at an outlet: { classId: bp }. */
function inclusiveRates(app, outletId) {
  const util = u();
  const o = util.one(app, 'SELECT tax_mode FROM outlets WHERE id = {:id}', { tax_mode: '' }, { id: outletId });
  const mode = o !== null ? o.tax_mode : 'exclusive';
  const out = {};
  for (const r of L('lib_tax').ratesFor(app, outletId, L('lib_outlets').today(app, outletId), 'dine_in')) {
    const inc = r.inclusive === null || r.inclusive === undefined ? mode === 'inclusive' : r.inclusive === true;
    if (!inc) continue;
    out[r.class] = (out[r.class] || 0) + Number(r.rate_bp || 0);
  }
  return out;
}

/** A menu item's default price at an outlet: { gross, net } minor (net without inclusive tax), or null. */
function priceAt(app, outletId, menuItem, rates, ctxCache) {
  const M = L('lib_menu');
  const cache = ctxCache || {};
  if (cache.op === undefined) cache.op = M.outletPrices(app, outletId);
  if (cache.same === undefined) {
    const o = u().one(app, 'SELECT currency FROM outlets WHERE id = {:id}', { currency: '' }, { id: outletId });
    cache.same = o !== null && o.currency === M.currency(app);
  }
  const prices = M.pricesAt(menuItem, cache.op[menuItem.id], cache.same);
  if (prices === null) return null;
  const gross = prices.default;
  const bp = (rates || {})[menuItem.tax_class] || 0;
  const net = bp > 0 ? Math.round((gross * 10000) / (10000 + bp)) : gross;
  return { gross: gross, net: net };
}

/**
 * The plate cost of a menu item at an outlet (lib_stock.costOf contract):
 * { cost_minor, margin_bp, known, missing, price_minor, net_minor, recipe, status, portions }.
 */
function costOfItem(app, menuItemId, outletId, cxIn, rates, cache) {
  const cx = cxIn || context(app, false);
  const mi = L('lib_menu').itemById(app, menuItemId);
  if (mi === null) throw u().fail(404, 'No menu item ' + menuItemId + '. Run items.list.', 'not_found', { param: 'item' });
  const r = cx.forItem(menuItemId);
  const pr = outletId ? priceAt(app, outletId, mi, rates || inclusiveRates(app, outletId), cache) : null;
  if (r === null) return { item: mi.id, name: mi.name, recipe: null, status: '', cost_minor: null, cost_e4: 0, margin_bp: null, known: false, missing: [], price_minor: pr ? pr.gross : null, net_minor: pr ? pr.net : null, portions: 0, allergens: [] };
  const rc = recipeCost(cx, r);
  const portions = r.yield_qty > 0 ? r.yield_qty : 1;
  const per = rc.total_e4 / portions;
  const cost = Math.round(per / 10000);
  const margin = pr !== null && pr.net > 0 ? Math.round(((pr.net - per / 10000) / pr.net) * 10000) : null;
  return { item: mi.id, name: mi.name, recipe: r.id, status: r.status, cost_minor: cost, cost_e4: Math.round(per), margin_bp: margin, known: rc.known, missing: rc.missing, price_minor: pr ? pr.gross : null, net_minor: pr ? pr.net : null, portions: portions, allergens: rc.allergens };
}

/* ---------------------------------------------------------- depletion */

/**
 * What a recipe takes out of stock for `factor` of its yield:
 * acc[stockItemId] += count units. A stocked prep item depletes itself; a
 * base sub-recipe explodes into its own lines. Lines without a stock item
 * or a conversion are skipped (costing lists them).
 */
function explode(cx, r, factor, acc, seenIn) {
  const seen = Object.assign({}, seenIn || {});
  seen[r.id] = true;
  for (const ln of r.lines) {
    const yp = Number(ln.yield_pct) > 0 && Number(ln.yield_pct) < 100 ? Number(ln.yield_pct) / 100 : 1;
    let stockId = ln.stock_item || '';
    let sub = null;
    if (stockId === '' && ln.recipe) {
      sub = cx.recipe(ln.recipe);
      if (sub !== null && sub.stock_item) stockId = sub.stock_item;
    }
    if (stockId !== '') {
      const it = cx.item(stockId);
      if (it === null) continue;
      const c = U().toCount(it, ln.qty, ln.unit || it.count_unit);
      if (c === null) continue;
      acc[stockId] = (acc[stockId] || 0) + (c / yp) * factor;
    } else if (sub !== null && !seen[sub.id]) {
      const q = inYield(sub, ln.qty, ln.unit || sub.yield_unit);
      const y = yieldQty(cx, sub);
      if (q === null || !(y > 0)) continue;
      explode(cx, sub, (q / yp / y) * factor, acc, seen);
    }
  }
  return acc;
}

module.exports = { context: context, recipeCost: recipeCost, unitCost: unitCost, yieldQty: yieldQty, yieldCount: yieldCount, inclusiveRates: inclusiveRates, priceAt: priceAt, costOfItem: costOfItem, explode: explode, parse: parse, union: union };
