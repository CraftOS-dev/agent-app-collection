/// <reference path="../pb_data/types.d.ts" />
/**
 * Stock items: the list with on hand per outlet, one item in full (units,
 * yields, density, par, suppliers, cost history, moves), adding and
 * changing items, archive, manual adjustments, shelf order for counting,
 * CSV import with undo, and the stock settings.
 *
 * A cost is given in major units per count unit ("1.20" a kg), or as a pack
 * price ("30.00" for 25 kg: price, per_qty, per_unit); the item's yield on
 * receipt raises it (cost / yield). Costs are kept as e4 (minor x 10,000).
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

const KINDS = ['ingredient', 'prep', 'packaging', 'drink', 'other'];

/** The business currency (stock is costed in it). */
function cur(app) {
  return L('lib_menu').currency(app);
}

/** A major-unit amount (up to 4 extra decimals) -> e4 (minor x 10,000), null when absent. */
function e4Of(p, name, currency) {
  const util = u();
  if (!util.has(p, name) || util.scalar(p[name]) === '') return null;
  const raw = String(util.scalar(p[name])).trim();
  if (!/^\d+(\.\d+)?$/.test(raw)) throw util.fail(400, name + ' is an amount in ' + currency + ' with "." as the decimal point, e.g. 1.25', 'invalid_amount', { param: name });
  const v = Number(raw) * Math.pow(10, L('lib_money').exponent(currency)) * 10000;
  if (!Number.isFinite(v)) throw util.fail(400, name + ' is too large.', 'invalid_amount', { param: name });
  return Math.round(v);
}

function e4Text(e4, currency) {
  const exp = L('lib_money').exponent(currency);
  const v = e4 / 10000 / Math.pow(10, exp);
  return String(Math.round(v * 1e4) / 1e4);
}

/** A stock item by id or exact name (404 naming stock.items). */
function itemRef(ctx, ref, param) {
  const util = u();
  const r = String(ref || '').trim();
  if (r === '') throw util.fail(400, 'Give the stock item id or name.', 'missing_param', { param: param || 'item' });
  return util.byIdOrName(ctx.app, 'stock_items', r, 'name', 'stock.items');
}

function unitsParam(p, name) {
  const util = u();
  const raw = util.list(p, name);
  if (raw === undefined) return undefined;
  return raw.map((x, i) => {
    const n = U().norm(x && x.name);
    const f = Number(x && x.to_count);
    if (n === '' || n.length > 30) throw util.fail(400, name + '[' + i + '].name is the unit name (case, bag, ml).', 'invalid_param', { param: name });
    if (!(f > 0)) throw util.fail(400, name + '[' + i + '].to_count is how many count units one ' + n + ' is (more than 0).', 'invalid_param', { param: name });
    return { name: n, to_count: Math.round(f * 1e12) / 1e12 };
  });
}

function codes(p, name) {
  const raw = u().list(p, name);
  if (raw === undefined) return undefined;
  return raw.map((x) => String(x || '').trim()).filter((x) => x !== '' && x.length <= 30);
}

/* ---------------------------------------------------------------- views */

const LIST_SHAPE = { id: '', name: '', kind: '', category: '', count_unit: '', units: '', density_g_per_ml: -0, yield_pct: -0, cost_minor: 0, cost_e4: 0, par: '', storage: '', shelf: 0, allergens: '', active: false, agent_made: false, auto86: false, notes: '', suppliers: 0 };

function listRow(r, levels, outletId) {
  const C = L('lib_stock_cost');
  const par = C.parse(r.par, {}) || {};
  const p = outletId ? par[outletId] || null : null;
  const here = outletId ? levels[r.id + ':' + outletId] || 0 : 0;
  const on = {};
  for (const k of Object.keys(levels)) if (k.indexOf(r.id + ':') === 0) on[k.slice(r.id.length + 1)] = U().q(levels[k]);
  return {
    id: r.id,
    name: r.name,
    kind: r.kind,
    category: r.category,
    count_unit: r.count_unit,
    units: C.parse(r.units, []),
    density_g_per_ml: r.density_g_per_ml || null,
    yield_pct: r.yield_pct > 0 ? r.yield_pct : 100,
    cost_minor: r.cost_minor,
    cost_e4: r.cost_e4,
    storage: r.storage,
    shelf: r.shelf,
    allergens: C.parse(r.allergens, []),
    active: r.active,
    agent_made: r.agent_made,
    auto86: r.auto86,
    suppliers: r.suppliers,
    on_hand: on,
    here: U().q(here),
    value_minor: Math.round((here * r.cost_e4) / 10000),
    par: p && typeof p.par === 'number' ? p.par : null,
    reorder_at: p && typeof p.reorder_at === 'number' ? p.reorder_at : null,
    below: p !== null && typeof p.reorder_at === 'number' && here <= p.reorder_at,
    par_all: par,
  };
}

function levelMap(app, itemIds) {
  const out = {};
  const util = u();
  const rows = itemIds === undefined ? util.rows(app, 'SELECT item, outlet, qty FROM stock_levels', { item: '', outlet: '', qty: -0 }) : [];
  if (itemIds !== undefined) {
    for (const id of itemIds) for (const r of util.rows(app, 'SELECT item, outlet, qty FROM stock_levels WHERE item = {:i}', { item: '', outlet: '', qty: -0 }, { i: id })) rows.push(r);
  }
  for (const r of rows) out[r.item + ':' + r.outlet] = r.qty;
  return out;
}

/** stock.items: the items with on hand here and per outlet, value, par and the reorder flag. */
function listOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const outlet = L('lib_outlets').pick(ctx, util.str(p, 'outlet', ''));
  const oid = outlet !== null ? outlet.id : '';
  const where = [];
  const bind = {};
  const archived = util.bool(p, 'archived', false);
  where.push(archived ? 'i.active = FALSE' : 'i.active = TRUE');
  const q = util.squash(util.str(p, 'q', ''));
  if (q !== '') {
    where.push("(i.name LIKE {:q} ESCAPE '\\' OR i.category LIKE {:q} ESCAPE '\\')");
    bind.q = util.like(q);
  }
  const kind = util.str(p, 'kind', '');
  if (kind !== '') {
    where.push('i.kind = {:k}');
    bind.k = kind;
  }
  const category = util.str(p, 'category', '');
  if (category !== '') {
    where.push('i.category = {:c}');
    bind.c = category;
  }
  const storage = util.str(p, 'storage', '');
  if (storage !== '') {
    where.push('i.storage = {:s}');
    bind.s = storage;
  }
  const cols = Object.keys(LIST_SHAPE)
    .filter((k) => k !== 'suppliers')
    .map((k) => 'i.' + k)
    .join(', ');
  const rows = util.rows(app, 'SELECT ' + cols + ', (SELECT COUNT(*) FROM supplier_items si WHERE si.stock_item = i.id AND si.active = TRUE) AS suppliers FROM stock_items i WHERE ' + where.join(' AND ') + ' ORDER BY i.name', LIST_SHAPE, bind);
  const levels = levelMap(app);
  let items = rows.map((r) => listRow(r, levels, oid));
  if (util.bool(p, 'below', false)) items = items.filter((x) => x.below);
  const total = items.length;
  const pg = util.page(p, 500, 2000);
  const cats = util.rows(app, "SELECT DISTINCT category AS c FROM stock_items WHERE category != '' ORDER BY category", { c: '' }).map((r) => r.c);
  const stores = util.rows(app, "SELECT DISTINCT storage AS c FROM stock_items WHERE storage != '' ORDER BY storage", { c: '' }).map((r) => r.c);
  return { outlet: oid, currency: cur(app), items: items.slice(pg.offset, pg.offset + pg.limit), total: total, categories: cats, storages: stores, outlets: L('lib_outlets').list(ctx).map((o) => ({ id: o.id, name: o.name })) };
}

/** stock.item: one item in full. */
function getOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const C = L('lib_stock_cost');
  const rec = itemRef(ctx, util.req(p, 'item'));
  const outlet = L('lib_outlets').pick(ctx, util.str(p, 'outlet', ''));
  const oid = outlet !== null ? outlet.id : '';
  const row = util.one(app, 'SELECT ' + Object.keys(LIST_SHAPE).filter((k) => k !== 'suppliers').join(', ') + ', 0 AS suppliers FROM stock_items WHERE id = {:id}', LIST_SHAPE, { id: rec.id });
  const levels = levelMap(app, [rec.id]);
  const out = listRow(row, levels, oid);
  out.notes = row.notes;
  out.currency = cur(app);
  out.cost_text = e4Text(row.cost_e4, out.currency);
  out.unit_choices = U().choices({ count_unit: row.count_unit, units: out.units, density_g_per_ml: row.density_g_per_ml });
  out.suppliers = util
    .rows(app, 'SELECT si.id AS id, si.supplier AS supplier, s.name AS supplier_name, si.sku AS sku, si.name AS name, si.pack AS pack, si.pack_to_count AS pack_to_count, si.price_minor AS price_minor, si.last_price_minor AS last_price_minor, si.price_changed_at AS price_changed_at, si.preferred AS preferred FROM supplier_items si JOIN suppliers s ON s.id = si.supplier WHERE si.stock_item = {:i} AND si.active = TRUE ORDER BY si.preferred DESC, s.name', { id: '', supplier: '', supplier_name: '', sku: '', name: '', pack: '', pack_to_count: -0, price_minor: 0, last_price_minor: 0, price_changed_at: '', preferred: false }, { i: rec.id });
  // Cost history: what each receipt and price change cost per count unit, oldest first.
  const hist = util.rows(app, "SELECT at, unit_cost_e4, kind, qty FROM stock_moves WHERE item = {:i} AND kind IN ('receive', 'prep_make') AND qty > 0 AND reverses = '' ORDER BY at DESC LIMIT 60", { at: '', unit_cost_e4: 0, kind: '', qty: -0 }, { i: rec.id });
  out.cost_history = hist
    .map((h) => ({ at: h.at, unit_cost_minor: Math.round(h.unit_cost_e4 / 10000), unit_cost_e4: h.unit_cost_e4, kind: h.kind }))
    .sort((a, b) => (a.at < b.at ? -1 : 1));
  out.price_history = util.rows(app, 'SELECT ph.at AS at, ph.price_minor AS price_minor, ph.prev_minor AS prev_minor, ph.change_bp AS change_bp, ph.pack_to_count AS pack_to_count, s.name AS supplier FROM price_history ph LEFT JOIN suppliers s ON s.id = ph.supplier WHERE ph.stock_item = {:i} ORDER BY ph.at DESC LIMIT 20', { at: '', price_minor: 0, prev_minor: 0, change_bp: 0, pack_to_count: -0, supplier: '' }, { i: rec.id });
  out.moves = movesRows(app, { item: rec.id, outlet: oid }, 30);
  const cx = C.context(app, true);
  out.used_in = [];
  for (const k of Object.keys(cx.recipes)) {
    const r = cx.recipes[k];
    if (r.lines.some((l) => l.stock_item === rec.id)) out.used_in.push({ recipe: r.id, kind: r.kind, item: r.item, stock_item: r.stock_item, name: r.name || nameOfRecipe(app, r) });
  }
  if (row.kind === 'prep') {
    const pr = cx.forStock(rec.id);
    out.recipe = pr !== null ? pr.id : '';
    if (pr !== null) {
      const uc = C.unitCost(cx, rec.id, {});
      out.recipe_cost_minor = Math.round(uc.e4 / 10000);
    }
  }
  out.reorder = oid !== '' ? L('lib_stock_buy').suggestionFor(app, oid, rec.id) : null;
  return out;
}

function nameOfRecipe(app, r) {
  if (r.item) {
    const m = u().one(app, 'SELECT name FROM menu_items WHERE id = {:id}', { name: '' }, { id: r.item });
    return m !== null ? m.name : '';
  }
  if (r.stock_item) {
    const s = u().one(app, 'SELECT name FROM stock_items WHERE id = {:id}', { name: '' }, { id: r.stock_item });
    return s !== null ? s.name : '';
  }
  return r.name;
}

const MOVE_SHAPE = { id: '', item: '', name: '', count_unit: '', outlet: '', kind: '', qty: -0, cost_minor: 0, ref_collection: '', ref_id: '', ref_line: '', staff: '', reason: '', at: '', day: '', reversed_by: '', reverses: '' };

function movesRows(app, f, limit) {
  const util = u();
  const where = ['1 = 1'];
  const bind = {};
  if (f.item) {
    where.push('m.item = {:i}');
    bind.i = f.item;
  }
  if (f.outlet) {
    where.push('m.outlet = {:o}');
    bind.o = f.outlet;
  }
  if (f.kind) {
    where.push('m.kind = {:k}');
    bind.k = f.kind;
  }
  if (f.from) {
    where.push('m.day >= {:f}');
    bind.f = f.from;
  }
  if (f.to) {
    where.push('m.day <= {:t}');
    bind.t = f.to;
  }
  return util.rows(app, 'SELECT m.id AS id, m.item AS item, i.name AS name, i.count_unit AS count_unit, m.outlet AS outlet, m.kind AS kind, m.qty AS qty, m.cost_minor AS cost_minor, m.ref_collection AS ref_collection, m.ref_id AS ref_id, m.ref_line AS ref_line, m.staff AS staff, m.reason AS reason, m.at AS at, m.day AS day, m.reversed_by AS reversed_by, m.reverses AS reverses FROM stock_moves m JOIN stock_items i ON i.id = m.item WHERE ' + where.join(' AND ') + ' ORDER BY m.at DESC, m.created DESC LIMIT ' + Math.max(1, Math.min(500, limit || 50)), MOVE_SHAPE, bind);
}

/** stock.moves: the ledger, newest first. */
function movesOp(ctx, p) {
  const util = u();
  const outlet = L('lib_outlets').pick(ctx, util.str(p, 'outlet', ''));
  const item = util.str(p, 'item', '');
  const it = item !== '' ? itemRef(ctx, item) : null;
  return { moves: movesRows(ctx.app, { item: it !== null ? it.id : '', outlet: outlet !== null ? outlet.id : '', kind: util.str(p, 'kind', ''), from: util.day(p, 'from', ''), to: util.day(p, 'to', '') }, util.int(p, 'limit', 100, 1, 500)) };
}

/* --------------------------------------------------------------- writes */

/** The fields of an item from params (only those given). */
function readFields(ctx, p, rec, currency) {
  const util = u();
  const f = {};
  const name = util.str(p, 'name', undefined);
  if (name !== undefined) {
    const n = util.squash(name);
    if (n === '' || n.length > 120) throw util.fail(400, 'name is 1 to 120 characters.', 'invalid_param', { param: 'name' });
    f.name = n;
  }
  const kind = util.oneOf(p, 'kind', KINDS, undefined);
  if (kind !== undefined) f.kind = kind;
  const cat = util.text(p, 'category', 60, undefined);
  if (cat !== undefined) f.category = util.squash(cat);
  const cu = util.str(p, 'count_unit', undefined);
  if (cu !== undefined) {
    const n = U().norm(cu);
    if (n === '' || n.length > 30) throw util.fail(400, 'count_unit is the unit you count in: kg, g, l, ml, each, or a pack name such as bottle.', 'invalid_param', { param: 'count_unit' });
    f.count_unit = n;
  }
  const units = unitsParam(p, 'units');
  if (units !== undefined) f.units = units;
  const dens = util.num(p, 'density', { min: 0, max: 30 });
  if (dens !== null) f.density_g_per_ml = dens;
  const y = util.num(p, 'yield_pct', { min: 1, max: 100 });
  if (y !== null) f.yield_pct = y;
  const st = util.text(p, 'storage', 60, undefined);
  if (st !== undefined) f.storage = util.squash(st);
  const al = codes(p, 'allergens');
  if (al !== undefined) f.allergens = al;
  const notes = util.text(p, 'notes', 500, undefined);
  if (notes !== undefined) f.notes = notes;
  const a86 = util.bool(p, 'auto86', undefined);
  if (a86 !== undefined) f.auto86 = a86;
  // Cost: per count unit, or a pack price.
  const probe = { count_unit: f.count_unit || (rec ? rec.getString('count_unit') : ''), units: f.units || (rec ? util.jsonOf(rec, 'units', []) : []), density_g_per_ml: f.density_g_per_ml !== undefined ? f.density_g_per_ml : rec ? rec.getFloat('density_g_per_ml') : 0 };
  const yieldPct = f.yield_pct !== undefined ? f.yield_pct : rec && rec.getFloat('yield_pct') > 0 ? rec.getFloat('yield_pct') : 100;
  const cost = e4Of(p, 'cost', currency);
  const price = e4Of(p, 'price', currency);
  if (cost !== null) f.cost_e4 = Math.round(cost / (yieldPct / 100));
  else if (price !== null) {
    const perQty = util.num(p, 'per_qty', { min: 0 });
    const perUnit = util.str(p, 'per_unit', '') || probe.count_unit;
    const n = U().toCount(probe, perQty === null ? 1 : perQty, perUnit);
    if (n === null || !(n > 0)) throw util.fail(400, 'per_unit ' + perUnit + ' does not convert to ' + probe.count_unit + ': add the unit to the item (units) or a density.', 'no_conversion', { param: 'per_unit' });
    f.cost_e4 = Math.round(price / n / (yieldPct / 100));
  }
  if (f.cost_e4 !== undefined) f.cost_minor = Math.round(f.cost_e4 / 10000);
  return f;
}

function parFields(ctx, p, rec) {
  const util = u();
  const par = util.num(p, 'par', { min: 0 });
  const at = util.num(p, 'reorder_at', { min: 0 });
  const clear = util.bool(p, 'clear_par', false);
  if (par === null && at === null && !clear) return null;
  const o = L('lib_outlets').outletOf(ctx, p);
  const all = rec ? util.jsonOf(rec, 'par', {}) || {} : {};
  if (clear) delete all[o.id];
  else {
    const prev = all[o.id] || {};
    all[o.id] = { par: par !== null ? par : typeof prev.par === 'number' ? prev.par : null, reorder_at: at !== null ? at : typeof prev.reorder_at === 'number' ? prev.reorder_at : par !== null ? U().q(par / 2) : null };
    if (all[o.id].par !== null && all[o.id].reorder_at !== null && all[o.id].reorder_at > all[o.id].par) throw util.fail(400, 'reorder_at is at or under par.', 'invalid_param', { param: 'reorder_at' });
  }
  return { par: all, outlet: o.id };
}

function viewOf(ctx, id) {
  return getOp(ctx, { item: id });
}

/** A short answer for writes (what the screens and the undo need). */
function brief(app, id) {
  const r = app.findRecordById('stock_items', id);
  return { id: r.id, name: r.getString('name'), kind: r.getString('kind'), category: r.getString('category'), count_unit: r.getString('count_unit'), cost_minor: r.getInt('cost_minor'), cost_e4: r.getInt('cost_e4'), par: u().jsonOf(r, 'par', {}), active: r.getBool('active'), agent_made: r.getBool('agent_made') };
}

/** stock-edit.add: a new stock item (with an optional cost, par and supplier). */
function addOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const currency = cur(app);
  const f = readFields(ctx, p, null, currency);
  if (f.name === undefined) throw util.fail(400, 'name is required.', 'missing_param', { param: 'name' });
  if (f.count_unit === undefined) throw util.fail(400, 'count_unit is required: kg, g, l, ml, each or a pack name.', 'missing_param', { param: 'count_unit' });
  const dup = util.one(app, 'SELECT id FROM stock_items WHERE LOWER(name) = LOWER({:n}) AND active = TRUE LIMIT 1', { id: '' }, { n: f.name });
  if (dup !== null) throw util.fail(409, 'There is already a stock item called ' + f.name + '.', 'duplicate', { item: dup.id });
  const rec = util.newRecord(app, 'stock_items');
  rec.set('kind', 'ingredient');
  rec.set('yield_pct', 100);
  rec.set('units', []);
  rec.set('allergens', []);
  rec.set('par', {});
  rec.set('active', true);
  rec.set('currency', currency);
  rec.set('cost_e4', 0);
  rec.set('cost_minor', 0);
  for (const k of Object.keys(f)) rec.set(k, f[k]);
  rec.set('agent_made', ctx.isAgent === true);
  const pf = parFields(ctx, p, null);
  if (pf !== null) rec.set('par', pf.par);
  const maxShelf = util.one(app, 'SELECT COALESCE(MAX(shelf), 0) AS n FROM stock_items WHERE storage = {:s}', { n: 0 }, { s: rec.getString('storage') });
  rec.set('shelf', (maxShelf !== null ? maxShelf.n : 0) + 10);
  app.save(rec);
  const sup = util.str(p, 'supplier', '');
  if (sup !== '') {
    L('lib_stock_buy').linkSupplier(ctx, rec, sup, p, currency);
  }
  L('lib_audit').note(ctx, { collection: 'stock_items', record: rec.id, summary: 'Added stock item ' + f.name, after: { name: f.name, count_unit: f.count_unit } });
  const out = brief(app, rec.id);
  out.undo = { collection: 'stock_items', id: rec.id, created: true };
  return out;
}

/** stock-edit.update: change an item (only the fields given); par and reorder point at an outlet. */
function updateOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const rec = itemRef(ctx, util.req(p, 'item'));
  const f = readFields(ctx, p, rec, cur(app));
  const before = {};
  for (const k of Object.keys(f)) before[k] = rec.get(k);
  if (f.name !== undefined && f.name.toLowerCase() !== rec.getString('name').toLowerCase()) {
    const dup = util.one(app, 'SELECT id FROM stock_items WHERE LOWER(name) = LOWER({:n}) AND active = TRUE AND id != {:id} LIMIT 1', { id: '' }, { n: f.name, id: rec.id });
    if (dup !== null) throw util.fail(409, 'There is already a stock item called ' + f.name + '.', 'duplicate', { item: dup.id });
  }
  const pf = parFields(ctx, p, rec);
  if (pf !== null) {
    before.par = util.jsonOf(rec, 'par', {});
    f.par = pf.par;
  }
  if (Object.keys(f).length === 0) throw util.fail(400, 'Nothing to change: give a field such as name, cost, par or units.', 'empty_change');
  for (const k of Object.keys(f)) rec.set(k, f[k]);
  app.save(rec);
  if (pf !== null) refreshBelow(app, rec, pf.outlet);
  L('lib_audit').note(ctx, { collection: 'stock_items', record: rec.id, summary: 'Changed stock item ' + rec.getString('name') + ': ' + Object.keys(f).join(', '), before: before, after: f });
  const out = brief(app, rec.id);
  out.undo = { collection: 'stock_items', id: rec.id, before: JSON.parse(JSON.stringify(before)) };
  return out;
}

/** After a par change: the level's below flag follows (no ask fires from a par change). */
function refreshBelow(app, rec, outletId) {
  const util = u();
  const lv = util.findOne(app, 'stock_levels', 'item = {:i} && outlet = {:o}', { i: rec.id, o: outletId });
  if (lv === null) return;
  const par = L('lib_stock_ledger').parOf(rec, outletId);
  lv.set('below', par !== null && par.reorder_at !== null && lv.getFloat('qty') <= par.reorder_at);
  app.save(lv);
}

function archiveOp(ctx, p) {
  return setActive(ctx, p, false);
}
function restoreOp(ctx, p) {
  return setActive(ctx, p, true);
}
function setActive(ctx, p, on) {
  const rec = itemRef(ctx, u().req(p, 'item'));
  rec.set('active', on);
  ctx.app.save(rec);
  L('lib_audit').note(ctx, { collection: 'stock_items', record: rec.id, summary: (on ? 'Restored ' : 'Archived ') + rec.getString('name') });
  return viewOf(ctx, rec.id);
}

/** stock-edit.adjust: a manual change of stock at an outlet (a correction, a found case, a staff meal). */
function adjustOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const rec = itemRef(ctx, util.req(p, 'item'));
  const o = L('lib_outlets').outletOf(ctx, p);
  const qty = util.num(p, 'qty', {});
  if (qty === null || qty === 0) throw util.fail(400, 'qty is the change: more than 0 adds, less than 0 takes away.', 'missing_param', { param: 'qty' });
  const unit = util.str(p, 'unit', '') || rec.getString('count_unit');
  const item = { count_unit: rec.getString('count_unit'), units: util.jsonOf(rec, 'units', []), density_g_per_ml: rec.getFloat('density_g_per_ml') };
  const c = U().toCount(item, qty, unit);
  if (c === null) throw util.fail(400, unit + ' does not convert to ' + item.count_unit + '.', 'no_conversion', { param: 'unit' });
  const reason = util.squash(util.text(p, 'reason', 200, ''));
  if (reason === '') throw util.fail(400, 'reason is required (what happened).', 'missing_param', { param: 'reason' });
  let res = null;
  app.runInTransaction((tx) => {
    res = L('lib_stock_ledger').post(tx, [{ item: rec.id, outlet: o.id, kind: 'adjust', qty: c, ref_collection: 'stock_items', ref_id: rec.id, reason: reason }], { staff: who(ctx) });
    L('lib_stock').after(tx, ctx, res);
  });
  L('lib_audit').note(ctx, { collection: 'stock_items', record: rec.id, outlet: o.id, summary: 'Adjusted ' + rec.getString('name') + ' by ' + U().qtyText(c) + ' ' + rec.getString('count_unit') + ' (' + reason + ')' });
  return { item: rec.id, outlet: o.id, qty: U().q(c), on_hand: L('lib_stock_ledger').onHand(app, o.id, rec.id), move: res.moves.length > 0 ? res.moves[0].id : '' };
}

function who(ctx) {
  if (ctx.isAgent) return 'Your AI agent';
  return ctx.name || '';
}

/** stock-edit.shelf-order: the order items are counted in, within a storage area. */
function shelfOrderOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const ids = (util.list(p, 'items') || []).map((x) => String(x || ''));
  if (ids.length === 0) throw util.fail(400, 'items is the list of item ids in shelf order.', 'missing_param', { param: 'items' });
  const storage = util.squash(util.text(p, 'storage', 60, ''));
  const before = [];
  ids.forEach((id, i) => {
    const r = util.byId(app, 'stock_items', id);
    if (r === null) throw util.fail(404, 'No stock item ' + id + '.', 'not_found', { param: 'items' });
    before.push({ id: id, before: { shelf: r.getInt('shelf'), storage: r.getString('storage') } });
    r.set('shelf', (i + 1) * 10);
    if (util.has(p, 'storage')) r.set('storage', storage);
    app.save(r);
  });
  L('lib_audit').note(ctx, { collection: 'stock_items', record: '', summary: 'Shelf order of ' + (storage || 'stock') + ' (' + ids.length + ' items)' });
  return { items: ids, undo: { collection: 'stock_items', items: before } };
}

/* ---------------------------------------------------------------- import */

const IMPORT_COLS = ['name', 'kind', 'category', 'count_unit', 'cost', 'storage', 'par', 'reorder_at', 'supplier', 'pack', 'pack_qty', 'price', 'sku', 'allergens'];

/**
 * stock-edit.import: CSV rows into stock items (and supplier links). With
 * dry_run the rows are checked and nothing is kept (the same code runs in a
 * transaction that is rolled back). Each import has a batch id for undo.
 */
function importOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const csv = util.req(p, 'csv');
  if (csv.length > 500000) throw util.fail(400, 'The file is too large (at most 500 KB).', 'invalid_param', { param: 'csv' });
  const dry = util.bool(p, 'dry_run', false);
  const parsed = util.csvObjects(csv);
  if (parsed.header.indexOf('name') < 0 || parsed.header.indexOf('count_unit') < 0) throw util.fail(400, 'The first row names the columns; name and count_unit are needed. Columns: ' + IMPORT_COLS.join(', ') + '.', 'invalid_param', { param: 'csv' });
  const batch = 'imp' + util.token(12).toLowerCase().replace(/[^a-z0-9]/g, 'x');
  const outlet = L('lib_outlets').pick(ctx, util.str(p, 'outlet', ''));
  const report = [];
  const OK = '__stock_import_dry__';
  let made = 0;
  try {
    app.runInTransaction((tx) => {
      const c = Object.assign({}, ctx, { app: tx, audited: true });
      parsed.items.forEach((row, i) => {
        const line = i + 2;
        try {
          if (String(row.name || '').trim() === '') {
            report.push({ line: line, ok: false, error: 'name is empty' });
            return;
          }
          const params = { name: row.name, count_unit: row.count_unit, kind: row.kind || undefined, category: row.category || undefined, storage: row.storage || undefined, cost: row.cost || undefined, allergens: row.allergens ? JSON.stringify(row.allergens.split('|').map((x) => x.trim())) : undefined };
          if (outlet !== null && (row.par || row.reorder_at)) {
            params.outlet = outlet.id;
            if (row.par) params.par = row.par;
            if (row.reorder_at) params.reorder_at = row.reorder_at;
          }
          if (row.supplier) {
            params.supplier = row.supplier;
            params.pack = row.pack || undefined;
            params.pack_qty = row.pack_qty || undefined;
            params.supplier_price = row.price || undefined;
            params.sku = row.sku || undefined;
          }
          for (const k of Object.keys(params)) if (params[k] === undefined) delete params[k];
          const v = addOp(c, params);
          const r = tx.findRecordById('stock_items', v.id);
          r.set('import_batch', batch);
          tx.save(r);
          made++;
          report.push({ line: line, ok: true, name: v.name, id: v.id });
        } catch (err) {
          report.push({ line: line, ok: false, error: String((err && err.message) || err) });
        }
      });
      if (dry || report.some((x) => !x.ok)) throw new Error(OK);
    });
  } catch (err) {
    if (String((err && err.message) || err).indexOf(OK) < 0) throw err;
    return { dry_run: true, rows: report.length, ok: report.filter((x) => x.ok).length, problems: report.filter((x) => !x.ok), batch: '', kept: false };
  }
  L('lib_audit').note(ctx, { collection: 'stock_items', record: '', summary: 'Imported ' + made + ' stock items (batch ' + batch + ')' });
  return { dry_run: false, rows: report.length, ok: made, problems: [], batch: batch, kept: true };
}

/** stock-edit.import-undo: remove the items of an import that nothing has used since. */
function importUndoOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const batch = util.req(p, 'batch');
  const recs = util.findMany(app, 'stock_items', 'import_batch = {:b}', '', 0, { b: batch });
  if (recs.length === 0) throw util.fail(404, 'No import ' + batch + '.', 'not_found', { param: 'batch' });
  let removed = 0;
  const kept = [];
  app.runInTransaction((tx) => {
    for (const r of recs) {
      const used = util.count(tx, 'SELECT COUNT(*) AS n FROM stock_moves WHERE item = {:i}', { i: r.id }) + util.count(tx, "SELECT COUNT(*) AS n FROM recipes WHERE lines LIKE {:q} ESCAPE '\\'", { q: util.like(r.id) });
      if (used > 0) {
        kept.push(r.getString('name'));
        continue;
      }
      tx.delete(tx.findRecordById('stock_items', r.id));
      removed++;
    }
  });
  L('lib_audit').note(ctx, { collection: 'stock_items', record: '', summary: 'Undid import ' + batch + ': removed ' + removed + (kept.length > 0 ? ', kept ' + kept.length + ' in use' : '') });
  return { removed: removed, kept: kept };
}


/* ------------------------------------------------- proposals: previews */

function nameOfItem(app, ref) {
  const util = u();
  const r = util.byId(app, 'stock_items', String(ref || ''));
  if (r !== null) return r;
  const rows = util.rows(app, 'SELECT id FROM stock_items WHERE LOWER(name) = LOWER({:n}) LIMIT 1', { id: '' }, { n: String(ref || '') });
  return rows.length > 0 ? app.findRecordById('stock_items', rows[0].id) : null;
}

function previewAdd(ctx, p) {
  const fields = [];
  for (const k of ['count_unit', 'cost', 'price', 'category', 'par', 'reorder_at', 'supplier']) if (p[k] !== undefined && p[k] !== '') fields.push({ name: k, before: '', after: String(p[k]) });
  return { label: 'Add stock item ' + String(p.name || ''), target: '', fields: fields, risk: 'low' };
}

function previewUpdate(ctx, p) {
  const rec = nameOfItem(ctx.app, p.item);
  const fields = [];
  for (const k of Object.keys(p)) {
    if (k === 'item' || k === 'outlet' || p[k] === undefined || p[k] === '') continue;
    let before = '';
    if (rec !== null) {
      if (k === 'cost') before = e4Text(rec.getInt('cost_e4'), cur(ctx.app));
      else if (k === 'par' || k === 'reorder_at') {
        const o = L('lib_outlets').pick(ctx, u().str(p, 'outlet', ''));
        const par = o !== null ? (u().jsonOf(rec, 'par', {}) || {})[o.id] || {} : {};
        before = par[k] === undefined || par[k] === null ? '' : String(par[k]);
      } else if (k === 'density') before = String(rec.getFloat('density_g_per_ml') || '');
      else {
        const v = rec.get(k);
        before = v === undefined || v === null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
      }
    }
    fields.push({ name: k, before: before, after: typeof p[k] === 'object' ? JSON.stringify(p[k]) : String(p[k]) });
  }
  return { label: 'Change stock item ' + (rec !== null ? rec.getString('name') : String(p.item || '')), target: rec !== null ? 'stock_items:' + rec.id : '', fields: fields, risk: fields.some((x) => x.name === 'cost') ? 'medium' : 'low' };
}

function previewAdjust(ctx, p) {
  const rec = nameOfItem(ctx.app, p.item);
  const unit = String(p.unit || (rec !== null ? rec.getString('count_unit') : ''));
  return { label: 'Adjust ' + (rec !== null ? rec.getString('name') : String(p.item || '')) + ' by ' + (Number(p.qty) > 0 ? '+' : '') + String(p.qty) + ' ' + unit, target: rec !== null ? 'stock_items:' + rec.id : '', fields: [{ name: 'reason', before: '', after: String(p.reason || '') }], risk: 'medium' };
}

/* -------------------------------------------------------------- settings */

function settingsView(app) {
  const util = u();
  const s = L('lib_stock').settings(app);
  return {
    price_alert_bp: s.getInt('price_alert_bp'),
    margin_drift_bp: s.getInt('margin_drift_bp'),
    variance_caps: util.jsonOf(s, 'variance_caps', { '*': 200 }) || { '*': 200 },
    refund_return: util.jsonOf(s, 'refund_return', []) || [],
    refund_unopened_back: s.getBool('refund_unopened_back'),
    refund_reasons: L('lib_approve').reasonsOf(app, 'refund').map((r) => ({ code: r.code, label: r.label })),
    units: Object.keys(U().STD).map((k) => ({ code: k, dim: U().STD[k].d })),
    kinds: KINDS,
    currency: cur(app),
    automatic: { order_draft_below_par: L('lib_agent').automatic(app, 'order_draft_below_par'), menu_review_on_margin: L('lib_agent').automatic(app, 'menu_review_on_margin') },
  };
}

function settingsOp(ctx) {
  return settingsView(ctx.app);
}

/** stock-edit.settings: price alert threshold, margin drift threshold, variance caps per category, refunds that return stock. */
function settingsSaveOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const s = L('lib_stock').settings(app);
  const before = settingsView(app);
  const pa = util.num(p, 'price_alert_pct', { min: 0, max: 100 });
  if (pa !== null) s.set('price_alert_bp', Math.round(pa * 100));
  const md = util.num(p, 'margin_drift_pct', { min: 0, max: 100 });
  if (md !== null) s.set('margin_drift_bp', Math.round(md * 100));
  const caps = util.obj(p, 'variance_caps');
  if (caps !== undefined) {
    const out = {};
    for (const k of Object.keys(caps)) {
      const v = Number(caps[k]);
      if (!(v >= 0 && v <= 10000)) throw util.fail(400, 'variance_caps maps a category (or * for every other) to basis points (200 = 2%).', 'invalid_param', { param: 'variance_caps' });
      out[util.clip(k, 60)] = Math.round(v);
    }
    if (out['*'] === undefined) out['*'] = 200;
    s.set('variance_caps', out);
  }
  const rr = codes(p, 'refund_return');
  if (rr !== undefined) {
    const known = L('lib_approve')
      .reasonsOf(app, 'refund')
      .map((r) => r.code);
    for (const c of rr) if (known.indexOf(c) < 0) throw util.fail(400, 'Unknown refund reason ' + c + '. Reasons: ' + known.join(', ') + '.', 'invalid_param', { param: 'refund_return' });
    s.set('refund_return', rr);
  }
  const ub = util.bool(p, 'refund_unopened_back', null);
  if (ub !== null && ub !== undefined) s.set('refund_unopened_back', ub);
  app.save(s);
  L('lib_audit').note(ctx, { collection: 'stock_settings', record: s.id, summary: 'Changed the stock settings', before: before, after: settingsView(app) });
  return settingsView(app);
}

module.exports = {
  KINDS: KINDS,
  brief: brief,
  cur: cur,
  e4Of: e4Of,
  e4Text: e4Text,
  itemRef: itemRef,
  levelMap: levelMap,
  listOp: listOp,
  getOp: getOp,
  movesOp: movesOp,
  movesRows: movesRows,
  addOp: addOp,
  updateOp: updateOp,
  archiveOp: archiveOp,
  restoreOp: restoreOp,
  adjustOp: adjustOp,
  shelfOrderOp: shelfOrderOp,
  importOp: importOp,
  importUndoOp: importUndoOp,
  settingsOp: settingsOp,
  settingsSaveOp: settingsSaveOp,
  who: who,
  nameOfItem: nameOfItem,
  previewAdd: previewAdd,
  previewUpdate: previewUpdate,
  previewAdjust: previewAdjust,
};
