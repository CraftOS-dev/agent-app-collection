/// <reference path="../pb_data/types.d.ts" />
/**
 * Recipes: the list of dishes with their plate cost and margin, one recipe
 * with its cost per line (missing costs flagged, never blocking), a live
 * preview while a recipe is typed, saving (your AI agent saves drafts
 * only), a change to a live recipe (a proposal from your AI agent),
 * publishing a draft (live recipes deplete stock), and asking your AI agent
 * to cost a dish (job recipe_draft).
 *
 * The cost block every answer carries: { total_minor, per_portion_minor,
 * portions, yield_qty, yield_unit, known, lines, missing, allergens,
 * price_minor, net_minor, margin_bp, food_cost_bp }.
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
function C() {
  return L('lib_stock_cost');
}

function recRef(ctx, ref) {
  const util = u();
  const r = util.byId(ctx.app, 'recipes', String(ref || '').trim());
  if (r === null) throw util.fail(404, 'No recipe ' + ref + '. Run recipes.list.', 'not_found', { param: 'recipe' });
  return r;
}

/** The cost block of a recipe object (from the context or a preview). */
function block(app, cx, r, outletId, menuItem, rates) {
  const rc = C().recipeCost(cx, r);
  const portions = r.kind === 'dish' ? (r.yield_qty > 0 ? r.yield_qty : 1) : 0;
  const per = portions > 0 ? rc.total_e4 / portions : 0;
  let price = null;
  if (menuItem && outletId) price = C().priceAt(app, outletId, menuItem, rates || C().inclusiveRates(app, outletId), {});
  const margin = price !== null && price.net > 0 && portions > 0 ? Math.round(((price.net - per / 10000) / price.net) * 10000) : null;
  const yq = C().yieldQty(cx, r);
  return {
    total_minor: Math.round(rc.total_e4 / 10000),
    per_portion_minor: portions > 0 ? Math.round(per / 10000) : null,
    per_unit_minor: r.kind !== 'dish' && yq > 0 ? Math.round(rc.total_e4 / yq / 10000) : null,
    portions: portions,
    yield_qty: r.kind === 'dish' ? portions : U().q(yq),
    yield_unit: r.kind === 'dish' ? 'portion' : r.yield_unit,
    known: rc.known,
    lines: rc.lines.map((l) => ({ index: l.index, stock_item: l.stock_item, recipe: l.recipe, name: l.name, qty: l.qty, unit: l.unit, yield_pct: l.yield_pct, note: l.note, qty_count: l.qty_count, count_unit: l.count_unit, unit_cost_minor: Math.round(l.unit_cost_e4 / 10000), unit_cost_e4: Math.round(l.unit_cost_e4), cost_minor: Math.round(l.cost_e4 / 10000), known: l.known, problem: l.problem })),
    missing: rc.missing,
    allergens: rc.allergens,
    price_minor: price !== null ? price.gross : null,
    net_minor: price !== null ? price.net : null,
    margin_bp: margin,
    food_cost_bp: margin !== null ? 10000 - margin : null,
  };
}

function recipeObj(rec) {
  const util = u();
  return {
    id: rec.id,
    item: rec.getString('item'),
    stock_item: rec.getString('stock_item'),
    name: rec.getString('name'),
    kind: rec.getString('kind'),
    yield_qty: rec.getFloat('yield_qty'),
    yield_unit: rec.getString('yield_unit'),
    cooking_yield_pct: rec.getFloat('cooking_yield_pct') > 0 ? rec.getFloat('cooking_yield_pct') : 100,
    lines: util.jsonOf(rec, 'lines', []) || [],
    status: rec.getString('status'),
    agent_made: rec.getBool('agent_made'),
    note: rec.getString('note'),
    updated: rec.getString('updated'),
  };
}

/** The allergen names of the outlet's list. */
function allergenNames(app, outletId) {
  const o = outletId ? u().one(app, 'SELECT allergen_list FROM outlets WHERE id = {:id}', { allergen_list: '' }, { id: outletId }) : null;
  return L('lib_countries').allergens(o !== null && o.allergen_list !== '' ? o.allergen_list : 'eu14');
}

/** recipes.list: dishes with cost and margin (and the ones without a recipe), prep items and base recipes. */
function listOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const outlet = L('lib_outlets').pick(ctx, util.str(p, 'outlet', ''));
  const oid = outlet !== null ? outlet.id : '';
  const cx = C().context(app, true);
  const rates = oid !== '' ? C().inclusiveRates(app, oid) : {};
  const cache = {};
  const q = util.squash(util.str(p, 'q', '')).toLowerCase();
  const M = L('lib_menu');
  const cats = {};
  for (const c of M.categoriesAll(app)) cats[c.id] = c;
  const dishes = M.itemsWhere(app, "status != 'archived'", {})
    .filter((it) => q === '' || it.name.toLowerCase().indexOf(q) >= 0)
    .map((it) => {
      const c = oid !== '' ? C().costOfItem(app, it.id, oid, cx, rates, cache) : C().costOfItem(app, it.id, '', cx, rates, cache);
      const r = cx.forItem(it.id);
      return { item: it.id, name: it.name, category: it.category, category_name: cats[it.category] ? cats[it.category].name : '', category_sort: cats[it.category] ? cats[it.category].sort : 0, sort: it.sort, item_status: it.status, recipe: c.recipe, status: c.status, agent_made: r !== null ? r.agent_made : false, cost_minor: c.cost_minor, price_minor: c.price_minor, net_minor: c.net_minor, margin_bp: c.margin_bp, known: c.known, missing: c.missing.length, allergens: c.allergens };
    });
  dishes.sort((a, b) => a.category_sort - b.category_sort || a.sort - b.sort || (a.name < b.name ? -1 : 1));
  const prep = [];
  const base = [];
  for (const k of Object.keys(cx.recipes)) {
    const r = cx.recipes[k];
    if (r.kind === 'dish') continue;
    const name = r.stock_item ? (cx.items[r.stock_item] ? cx.items[r.stock_item].name : '') : r.name;
    if (q !== '' && name.toLowerCase().indexOf(q) < 0) continue;
    const b = block(app, cx, r, oid, null, rates);
    const row = { recipe: r.id, stock_item: r.stock_item, name: name, status: r.status, agent_made: r.agent_made, yield_qty: b.yield_qty, yield_unit: b.yield_unit, total_minor: b.total_minor, per_unit_minor: b.per_unit_minor, known: b.known, missing: b.missing.length };
    if (r.kind === 'prep') prep.push(row);
    else base.push(row);
  }
  prep.sort((a, b) => (a.name < b.name ? -1 : 1));
  base.sort((a, b) => (a.name < b.name ? -1 : 1));
  const withRecipe = dishes.filter((d) => d.recipe !== null);
  const known = withRecipe.filter((d) => d.margin_bp !== null);
  return {
    outlet: oid,
    currency: I().cur(app),
    dishes: dishes,
    prep: prep,
    base: base,
    counts: { dishes: dishes.length, costed: withRecipe.length, missing: withRecipe.filter((d) => !d.known).length },
    avg_food_cost_bp: known.length > 0 ? Math.round(known.reduce((a, d) => a + (10000 - d.margin_bp), 0) / known.length) : null,
  };
}

function I() {
  return L('lib_stock_items');
}

/** The target a recipe call names: { kind, item (menu row) | stock (record) | recipe (record) }. */
function target(ctx, p) {
  const util = u();
  const itemRef = util.str(p, 'item', '');
  const stockRef = util.str(p, 'stock_item', '');
  const recipeRef = util.str(p, 'recipe', '');
  const given = [itemRef, stockRef, recipeRef].filter((x) => x !== '').length;
  if (given > 1) throw util.fail(400, 'Give one of item (a dish), stock_item (a prep item) or recipe.', 'invalid_param', { param: 'item' });
  if (itemRef !== '') {
    const mi = L('lib_menu_items').itemRef(ctx, itemRef);
    const rec = util.findOne(ctx.app, 'recipes', 'item = {:i}', { i: mi.id });
    return { kind: 'dish', menu: mi, rec: rec, name: mi.name };
  }
  if (stockRef !== '') {
    const st = I().itemRef(ctx, stockRef, 'stock_item');
    const rec = util.findOne(ctx.app, 'recipes', 'stock_item = {:i}', { i: st.id });
    return { kind: 'prep', stock: st, rec: rec, name: st.getString('name') };
  }
  if (recipeRef !== '') {
    const rec = recRef(ctx, recipeRef);
    const k = rec.getString('kind');
    if (k === 'dish') {
      const mi = L('lib_menu').itemById(ctx.app, rec.getString('item'));
      return { kind: 'dish', menu: mi, rec: rec, name: mi ? mi.name : '' };
    }
    if (k === 'prep') {
      const st = util.byId(ctx.app, 'stock_items', rec.getString('stock_item'));
      return { kind: 'prep', stock: st, rec: rec, name: st !== null ? st.getString('name') : '' };
    }
    return { kind: 'base', rec: rec, name: rec.getString('name') };
  }
  return { kind: 'base', rec: null, name: util.squash(util.str(p, 'name', '')) };
}

function view(ctx, t) {
  const app = ctx.app;
  const util = u();
  const outlet = L('lib_outlets').pick(ctx, util.str(ctx.params || {}, 'outlet', ''));
  const oid = outlet !== null ? outlet.id : '';
  const cx = C().context(app, false);
  const out = { kind: t.kind, name: t.name, item: t.menu ? t.menu.id : '', stock_item: t.stock ? t.stock.id : '', recipe: null, cost: null, ask: null, outlet: oid, currency: I().cur(app) };
  // The allergen names list is for the screens; your AI agent has allergens.list.
  if (!ctx.isAgent) out.allergen_names = allergenNames(app, oid);
  if (t.menu) {
    out.name = t.menu.name;
    out.item_status = t.menu.status;
    out.menu_allergens = t.menu.allergens;
    const mrec = util.byId(app, 'menu_items', t.menu.id);
    out.ask = mrec !== null ? L('lib_agent').view(mrec, 'recipe_draft') : null;
    out.review = mrec !== null ? L('lib_agent').view(mrec, 'menu_review') : null;
  }
  if (t.stock) {
    out.count_unit = t.stock.getString('count_unit');
  }
  if (t.rec !== null) {
    const r = cx.recipe(t.rec.id);
    out.recipe = r;
    out.cost = block(app, cx, r, oid, t.menu || null);
  }
  return out;
}

function getOp(ctx, p) {
  return view(ctx, target(ctx, p));
}

/** Lines from params, checked: [{ stock_item?, recipe?, name?, qty, unit, yield_pct?, note? }]. */
function readLines(ctx, raw, selfId) {
  const util = u();
  const app = ctx.app;
  return raw.map((x, i) => {
    const at = 'lines[' + i + ']';
    if (!x || typeof x !== 'object') throw util.fail(400, at + ' is an object.', 'invalid_param', { param: 'lines' });
    const qty = Number(x.qty);
    if (!(qty > 0) || !Number.isFinite(qty)) throw util.fail(400, at + '.qty is more than 0.', 'invalid_param', { param: 'lines' });
    const out = { qty: U().q(qty), unit: U().norm(x.unit) };
    if (x.stock_item) {
      const st = I().itemRef(ctx, String(x.stock_item), 'lines');
      out.stock_item = st.id;
      if (out.unit === '') out.unit = st.getString('count_unit');
    } else if (x.recipe) {
      const r = util.byId(app, 'recipes', String(x.recipe));
      if (r === null) throw util.fail(400, at + '.recipe is not a recipe.', 'invalid_param', { param: 'lines' });
      if (r.id === selfId) throw util.fail(400, at + ': a recipe cannot use itself.', 'invalid_param', { param: 'lines' });
      if (r.getString('kind') === 'dish') throw util.fail(400, at + ': a dish is not a sub-recipe (use a prep item or a base recipe).', 'invalid_param', { param: 'lines' });
      out.recipe = r.id;
      if (out.unit === '') out.unit = r.getString('yield_unit');
    } else {
      const n = util.clip(util.squash(String(x.name || '')), 120);
      if (n === '') throw util.fail(400, at + ' needs stock_item, recipe or name.', 'invalid_param', { param: 'lines' });
      out.name = n;
    }
    const y = Number(x.yield_pct);
    if (y > 0 && y < 100) out.yield_pct = y;
    const note = util.clip(util.squash(String(x.note || '')), 200);
    if (note !== '') out.note = note;
    return out;
  });
}

/** recipes.preview: the cost of lines as they are typed (nothing is saved). */
function previewOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const t = target(ctx, p);
  const lines = readLines(ctx, util.list(p, 'lines') || [], t.rec !== null ? t.rec.id : '');
  const outlet = L('lib_outlets').pick(ctx, util.str(p, 'outlet', ''));
  const cx = C().context(app, false);
  const r = {
    id: '',
    item: t.menu ? t.menu.id : '',
    stock_item: t.stock ? t.stock.id : '',
    name: t.name,
    kind: t.kind,
    yield_qty: util.num(p, 'yield_qty', { min: 0 }) || (t.kind === 'dish' ? 1 : 0),
    yield_unit: U().norm(util.str(p, 'yield_unit', '') || (t.stock ? t.stock.getString('count_unit') : t.kind === 'dish' ? 'portion' : '')),
    cooking_yield_pct: util.num(p, 'cooking_yield_pct', { min: 1, max: 400 }) || 100,
    lines: lines,
  };
  const res = { cost: block(app, cx, r, outlet !== null ? outlet.id : '', t.menu || null) };
  if (!ctx.isAgent) res.allergen_names = allergenNames(app, outlet !== null ? outlet.id : '');
  return res;
}

function computeStored(app, rec) {
  const cx = C().context(app, false);
  const r = cx.recipe(rec.id);
  const rc = C().recipeCost(cx, r);
  rec.set('cost_e4', Math.round(rc.total_e4));
  rec.set('cost_minor', Math.round(rc.total_e4 / 10000));
  rec.set('allergens', rc.allergens);
  rec.set('missing', rc.missing);
  app.save(rec);
}

/** A short answer for writes: the recipe and its stored cost. */
function short(rec) {
  const util = u();
  return { recipe: rec.id, kind: rec.getString('kind'), item: rec.getString('item'), stock_item: rec.getString('stock_item'), name: rec.getString('name'), status: rec.getString('status'), agent_made: rec.getBool('agent_made'), lines: (util.jsonOf(rec, 'lines', []) || []).length, cost_minor: rec.getInt('cost_minor'), missing: (util.jsonOf(rec, 'missing', []) || []).length, allergens: util.jsonOf(rec, 'allergens', []) || [] };
}

function writeRecipe(ctx, p, t, statusWanted) {
  const util = u();
  const app = ctx.app;
  const raw = util.list(p, 'lines');
  let rec = t.rec;
  const created = rec === null;
  const before = created ? null : { lines: util.jsonOf(rec, 'lines', []), yield_qty: rec.getFloat('yield_qty'), yield_unit: rec.getString('yield_unit'), cooking_yield_pct: rec.getFloat('cooking_yield_pct'), status: rec.getString('status'), note: rec.getString('note'), name: rec.getString('name') };
  if (created) {
    if (raw === undefined) throw util.fail(400, 'lines is required for a new recipe.', 'missing_param', { param: 'lines' });
    if (t.kind === 'base' && t.name === '') throw util.fail(400, 'name is required for a base recipe (a sub-recipe that is not stocked).', 'missing_param', { param: 'name' });
    rec = util.newRecord(app, 'recipes');
    rec.set('kind', t.kind);
    if (t.menu) rec.set('item', t.menu.id);
    if (t.stock) rec.set('stock_item', t.stock.id);
    rec.set('name', t.kind === 'base' ? t.name : '');
    rec.set('yield_qty', t.kind === 'dish' ? 1 : 0);
    rec.set('yield_unit', t.kind === 'dish' ? 'portion' : t.stock ? t.stock.getString('count_unit') : '');
    rec.set('cooking_yield_pct', 100);
    rec.set('status', 'draft');
    rec.set('lines', []);
  }
  if (raw !== undefined) rec.set('lines', readLines(ctx, raw, created ? '' : rec.id));
  const yq = util.num(p, 'yield_qty', { min: 0 });
  if (yq !== null) rec.set('yield_qty', yq);
  const yu = util.str(p, 'yield_unit', '');
  if (yu !== '') rec.set('yield_unit', U().norm(yu));
  const cy = util.num(p, 'cooking_yield_pct', { min: 1, max: 400 });
  if (cy !== null) rec.set('cooking_yield_pct', cy);
  const note = util.text(p, 'note', 1000, undefined);
  if (note !== undefined) rec.set('note', note);
  if (t.kind === 'base') {
    const nm = util.str(p, 'name', '');
    if (nm !== '') rec.set('name', util.clip(util.squash(nm), 120));
    if (rec.getString('yield_unit') === '') throw util.fail(400, 'yield_unit is required for a base recipe (kg, l, portion).', 'missing_param', { param: 'yield_unit' });
  }
  if (t.kind === 'prep' && !(rec.getFloat('yield_qty') > 0) && !(rec.getFloat('cooking_yield_pct') > 0 && U().isStd(rec.getString('yield_unit')))) throw util.fail(400, 'yield_qty is how much one batch makes (in ' + rec.getString('yield_unit') + ').', 'missing_param', { param: 'yield_qty' });
  if (statusWanted !== null) rec.set('status', statusWanted);
  rec.set('agent_made', ctx.isAgent === true ? true : created ? false : rec.getBool('agent_made'));
  app.save(rec);
  if (t.stock && !ctx.isAgent && t.stock.getString('kind') !== 'prep') {
    const st = app.findRecordById('stock_items', t.stock.id);
    st.set('kind', 'prep');
    app.save(st);
  }
  computeStored(app, rec);
  return { rec: rec, created: created, before: before };
}

/**
 * recipes.save: write a recipe (lines replace the list). People save it live
 * (it depletes stock from the next sale) or as a draft; your AI agent saves
 * drafts only and changes a live recipe through recipes.change.
 */
function saveOp(ctx, p) {
  const util = u();
  const t = target(ctx, p);
  if (t.rec !== null && t.rec.getString('status') === 'live' && ctx.isAgent) throw util.fail(409, 'This recipe is live: propose your version with recipes.change --recipe ' + t.rec.id + ' and the same params (a proposal a person accepts; it closes the recipe_draft ask with the cost before and after).', 'live_recipe', { recipe: t.rec.id });
  let status = null;
  if (ctx.isAgent) {
    status = 'draft';
    if (util.str(p, 'status', '') === 'live') util.note(ctx, 'Saved as a draft: your recipes stay drafts until a person publishes them (recipes.publish proposes it).');
  }
  else {
    const s = util.oneOf(p, 'status', ['draft', 'live'], '');
    status = s !== '' ? s : t.rec === null ? 'live' : null;
  }
  const res = writeRecipe(ctx, p, t, status);
  if (t.menu && ctx.isAgent) {
    const mi = util.byId(ctx.app, 'menu_items', t.menu.id);
    if (mi !== null) L('lib_agent').end(ctx.app, mi, 'recipe_draft', 'done', 'Drafted a recipe with ' + (util.jsonOf(res.rec, 'lines', []) || []).length + ' lines');
  }
  L('lib_audit').note(ctx, { collection: 'recipes', record: res.rec.id, summary: (res.created ? 'Wrote the recipe of ' : 'Changed the recipe of ') + (t.name || res.rec.getString('name')) + (res.rec.getString('status') === 'draft' ? ' (draft)' : '') });
  const out = short(ctx.app.findRecordById('recipes', res.rec.id));
  out.undo = res.created ? { collection: 'recipes', id: res.rec.id, created: true } : { collection: 'recipes', id: res.rec.id, before: res.before };
  return out;
}

/** recipes.change: change a live recipe (a proposal from your AI agent with the cost before and after). */
function changeOp(ctx, p) {
  const util = u();
  const rec = recRef(ctx, util.req(p, 'recipe'));
  const t = target(ctx, { recipe: rec.id });
  const res = writeRecipe(ctx, p, t, null);
  L('lib_audit').note(ctx, { collection: 'recipes', record: rec.id, summary: 'Changed the recipe of ' + (t.name || rec.getString('name')) });
  const out = short(ctx.app.findRecordById('recipes', rec.id));
  out.undo = { collection: 'recipes', id: rec.id, before: res.before };
  return out;
}

function previewChange(ctx, p) {
  const util = u();
  const app = ctx.app;
  const rec = util.byId(app, 'recipes', String(p.recipe || ''));
  if (rec === null) return { label: 'Change a recipe' };
  const t = target(ctx, { recipe: rec.id });
  const cx = C().context(app, false);
  const now = cx.recipe(rec.id);
  const next = Object.assign({}, now, { id: '' });
  const raw = util.list(p, 'lines');
  if (raw !== undefined) next.lines = readLines(ctx, raw, rec.id);
  if (util.num(p, 'yield_qty', { min: 0 }) !== null) next.yield_qty = util.num(p, 'yield_qty', { min: 0 });
  const a = C().recipeCost(cx, now).total_e4;
  const b = C().recipeCost(cx, next).total_e4;
  const cur = I().cur(app);
  return { label: 'Change the recipe of ' + (t.name || rec.getString('name')), target: 'recipes:' + rec.id, fields: [{ name: 'cost', before: L('lib_money').format(Math.round(a / 10000), cur), after: L('lib_money').format(Math.round(b / 10000), cur) }, { name: 'lines', before: String(now.lines.length), after: String(next.lines.length) }], risk: 'medium' };
}

function publishOp(ctx, p) {
  const util = u();
  const rec = recRef(ctx, util.req(p, 'recipe'));
  if (rec.getString('status') === 'live') throw util.fail(409, 'This recipe is live already.', 'live_recipe');
  if ((util.jsonOf(rec, 'lines', []) || []).length === 0) throw util.fail(409, 'The recipe has no lines.', 'empty_recipe');
  rec.set('status', 'live');
  ctx.app.save(rec);
  const t = target(ctx, { recipe: rec.id });
  L('lib_audit').note(ctx, { collection: 'recipes', record: rec.id, summary: 'Put the recipe of ' + (t.name || rec.getString('name')) + ' live' });
  const out = short(rec);
  out.undo = { collection: 'recipes', id: rec.id, before: { status: 'draft' } };
  return out;
}

function deleteOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const rec = recRef(ctx, util.req(p, 'recipe'));
  const used = util.count(app, "SELECT COUNT(*) AS n FROM recipes WHERE lines LIKE {:q} ESCAPE '\\' AND id != {:id}", { q: util.like('"' + rec.id + '"'), id: rec.id });
  if (used > 0) throw util.fail(409, 'Other recipes use this one: take it out of them first.', 'in_use');
  app.delete(rec);
  L('lib_audit').note(ctx, { collection: 'recipes', record: rec.id, summary: 'Deleted a recipe' });
  return { deleted: true, id: rec.id };
}

/** recipes.ask: "Cost this dish": your AI agent drafts its recipe (one ask at a time per dish). */
function askOp(ctx, p) {
  const util = u();
  const mi = L('lib_menu_items').itemRef(ctx, util.req(p, 'item'));
  const rec = ctx.app.findRecordById('menu_items', mi.id);
  const r = L('lib_agent').ask(ctx, rec, 'recipe_draft', { note: util.squash(util.text(p, 'note', 1000, '')), defer: true });
  L('lib_audit').note(ctx, { collection: 'menu_items', record: mi.id, summary: 'Asked your AI agent to cost ' + mi.name });
  return { ask: L('lib_agent').view(ctx.app.findRecordById('menu_items', mi.id), 'recipe_draft'), already: r.open === true };
}

function previewPublish(ctx, p) {
  const rec = u().byId(ctx.app, 'recipes', String(p.recipe || ''));
  if (rec === null) return { label: 'Put a recipe live' };
  const t = target(ctx, { recipe: rec.id });
  return { label: 'Put the recipe of ' + (t.name || (t.menu ? t.menu.name : rec.getString('name'))) + ' live', target: 'recipes:' + rec.id, fields: [{ name: 'status', before: 'draft', after: 'live' }], risk: 'low' };
}

/**
 * recipe_draft's line for the person who asked (lib_agent summary): the
 * plate cost, the food cost and margin at the price, and what is missing.
 */
function askResult(ctx, menuRec, opName, params, answer) {
  const util = u();
  if (opName === 'recipes.change') return changeResult(ctx, menuRec, params || {}, answer || {});
  const v = view(ctx, target(ctx, { item: menuRec.id }));
  if (v.recipe === null || v.cost === null) return '';
  const c = v.cost;
  const fmt = (m) => L('lib_money').format(m, v.currency);
  const parts = ['Draft recipe for ' + v.name + ': ' + (c.per_portion_minor !== null && c.per_portion_minor !== undefined ? fmt(c.per_portion_minor) + ' a portion' : 'cost not known yet')];
  if (c.net_minor > 0 && typeof c.food_cost_bp === 'number') parts.push('food cost ' + (c.food_cost_bp / 100).toFixed(1) + '% and margin ' + (c.margin_bp / 100).toFixed(1) + '% at ' + fmt(c.net_minor) + ' net');
  const missing = (c.missing || []).map((m) => m.name).filter((n) => n);
  if (missing.length > 0) parts.push(missing.length + ' ingredient' + (missing.length === 1 ? '' : 's') + ' without a cost yet (' + util.clip(missing.join(', '), 160) + '), so the cost is low until ' + (missing.length === 1 ? 'it is' : 'they are') + ' added to stock');
  return parts.join('; ') + '. Check it and publish it from the recipe.';
}

/** recipe_draft delivered by recipes.change (the dish has a live recipe): the dish its recipe belongs to. */
function dishOfRecipe(ctx, p) {
  const rec = u().byId(ctx.app, 'recipes', String((p && p.recipe) || ''));
  return rec !== null && rec.getString('kind') === 'dish' ? rec.getString('item') : '';
}

/**
 * recipe_draft's line when the dish already had a live recipe and your AI agent
 * proposed a change (recipes.change): the plate cost, food cost and margin before
 * and after, the ingredients it adds and drops, and what still has no cost.
 */
function changeResult(ctx, menuRec, p, answer) {
  const util = u();
  const app = ctx.app;
  const rec = util.byId(app, 'recipes', String(p.recipe || ''));
  if (rec === null) return '';
  const t = target(ctx, { recipe: rec.id });
  const ask = L('lib_agent').stateOf(menuRec, 'recipe_draft');
  let oid = ask && ask.outlet ? ask.outlet : '';
  if (oid === '') {
    const o = L('lib_outlets').pick(ctx, '');
    oid = o !== null ? o.id : '';
  }
  const cx = C().context(app, false);
  const now = cx.recipe(rec.id);
  const next = Object.assign({}, now, { id: '' });
  const raw = util.list(p, 'lines');
  if (raw !== undefined) next.lines = readLines(ctx, raw, rec.id);
  const yq = util.num(p, 'yield_qty', { min: 0 });
  if (yq !== null) next.yield_qty = yq;
  const a = block(app, cx, now, oid, t.menu || null);
  const b = block(app, cx, next, oid, t.menu || null);
  const cur = I().cur(app);
  const fmt = (m) => (m === null || m === undefined ? 'not known' : L('lib_money').format(m, cur));
  const pct = (bp) => (bp / 100).toFixed(1) + '%';
  const namesOf = (blk) => (blk.lines || []).map((l) => String(l.name || '').trim()).filter((n) => n !== '');
  const before = namesOf(a);
  const after = namesOf(b);
  const added = after.filter((n) => before.indexOf(n) < 0);
  const dropped = before.filter((n) => after.indexOf(n) < 0);
  const proposed = answer && answer.proposed === true;
  const parts = [(proposed ? 'Proposed a change to the live recipe of ' : 'Changed the live recipe of ') + (t.name || 'the dish') + ': ' + fmt(a.per_portion_minor) + ' to ' + fmt(b.per_portion_minor) + ' a portion'];
  if (typeof a.food_cost_bp === 'number' && typeof b.food_cost_bp === 'number') parts.push('food cost ' + pct(a.food_cost_bp) + ' to ' + pct(b.food_cost_bp) + ', margin ' + pct(a.margin_bp) + ' to ' + pct(b.margin_bp) + ' at ' + fmt(b.net_minor) + ' net');
  if (added.length > 0) parts.push('adds ' + util.clip(added.join(', '), 160));
  if (dropped.length > 0) parts.push('drops ' + util.clip(dropped.join(', '), 120));
  if (added.length === 0 && dropped.length === 0) parts.push(now.lines.length + ' lines, quantities changed');
  const missing = (b.missing || []).map((m) => m.name).filter((n) => n);
  if (missing.length > 0) parts.push(missing.length + ' without a cost yet (' + util.clip(missing.join(', '), 120) + ')');
  return parts.join('; ') + (proposed ? '. Accept it in the Inbox to make it live.' : '.');
}

module.exports = { dishOfRecipe: dishOfRecipe, changeResult: changeResult, askResult: askResult, previewPublish: previewPublish, listOp: listOp, getOp: getOp, previewOp: previewOp, saveOp: saveOp, changeOp: changeOp, previewChange: previewChange, publishOp: publishOp, deleteOp: deleteOp, askOp: askOp, block: block, allergenNames: allergenNames };
