/// <reference path="../pb_data/types.d.ts" />
/**
 * The allergen matrix of an outlet: every menu item sold there against the
 * allergens of the outlet's country list (data/allergens.js).
 *
 * A cell says where the allergen comes from:
 *   recipe  the dish's recipe rolls it up from its ingredients (lib_stock.allergensOf's
 *           roll-up, run over one preloaded costing context for the whole menu)
 *   manual  the menu item lists it itself (menu_items.allergens)
 *   both    both say so
 * Options that carry an allergen (an extra topping) are shown apart, and a
 * manager's sign-off adds what the dish may contain through cross contact.
 * A sign-off keeps the allergens it saw; when the recipe or the item
 * changes afterwards, the row says "changed since checked". Codes that are
 * not on the outlet's list are kept and shown as other.
 */

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}
function S() {
  return L('lib_safety');
}

const ITEM_SHAPE = { id: '', name: '', category: '', status: '', allergens: '', modifier_groups: '', outlets: '', sort: 0 };

function parse(text, dflt) {
  try {
    const v = text ? JSON.parse(text) : dflt;
    return v === null ? dflt : v;
  } catch {
    return dflt;
  }
}

function sameSet(a, b) {
  if (a.length !== b.length) return false;
  const s = a.slice().sort();
  const t = b.slice().sort();
  return s.every((x, i) => x === t[i]);
}

/** The matrix (the contract lib_safety.allergenMatrix): { list, allergens, rows }. opts.drafts adds draft items. */
function matrix(app, outletId, opts) {
  const util = u();
  const o = util.byId(app, 'outlets', outletId);
  const listId = o !== null && o.getString('allergen_list') !== '' ? o.getString('allergen_list') : 'eu14';
  const allergens = L('lib_countries').allergens(listId);
  const known = {};
  for (const a of allergens) known[a.code] = true;
  const cats = {};
  for (const c of util.rows(app, 'SELECT id, name, sort FROM menu_categories', { id: '', name: '', sort: 0 })) cats[c.id] = c;
  const statuses = opts && opts.drafts ? "('live', 'draft')" : "('live')";
  const items = util.rows(app, 'SELECT ' + Object.keys(ITEM_SHAPE).join(', ') + ' FROM menu_items WHERE status IN ' + statuses, ITEM_SHAPE).filter((it) => {
    const outs = parse(it.outlets, []);
    return !Array.isArray(outs) || outs.length === 0 || outs.indexOf(outletId) >= 0;
  });
  const recipeOf = {};
  for (const r of util.rows(app, "SELECT item, status FROM recipes WHERE item != ''", { item: '', status: '' })) recipeOf[r.item] = r.status;
  const options = {};
  for (const op of util.rows(app, "SELECT o.\"group\" AS grp, o.name AS name, o.allergens AS allergens FROM modifier_options o WHERE o.allergens NOT IN ('', '[]', 'null')", { grp: '', name: '', allergens: '' })) (options[op.grp] = options[op.grp] || []).push({ name: op.name, codes: parse(op.allergens, []) });
  const checks = {};
  for (const c of util.rows(app, 'SELECT item, codes, may_contain, checked_by, checked_at, note FROM allergen_checks WHERE outlet = {:o}', { item: '', codes: '', may_contain: '', checked_by: '', checked_at: '', note: '' }, { o: outletId })) checks[c.item] = c;
  // The roll-up of lib_stock.allergensOf (recipeCost over the dish's recipe), with one preloaded
  // costing context for the whole menu instead of one per item (about 1.5 ms an item otherwise).
  const C = Object.keys(recipeOf).length > 0 ? L('lib_stock_cost') : null;
  const cx = C !== null ? C.context(app, true) : null;
  const rollUp = (id) => {
    const r = cx.forItem(id);
    return r === null ? [] : C.recipeCost(cx, r).allergens || [];
  };
  const rows = items.map((it) => {
    const manual = parse(it.allergens, []).filter((x) => typeof x === 'string');
    const fromRecipe = recipeOf[it.id] !== undefined ? rollUp(it.id) : [];
    const codes = {};
    for (const c of fromRecipe) codes[c] = 'recipe';
    for (const c of manual) codes[c] = codes[c] === 'recipe' ? 'both' : 'manual';
    const opt = {};
    for (const g of parse(it.modifier_groups, [])) for (const x of options[g] || []) for (const c of x.codes) if (codes[c] === undefined) (opt[c] = opt[c] || []).indexOf(x.name) < 0 && opt[c].push(x.name);
    const ck = checks[it.id];
    const contains = Object.keys(codes).sort();
    const may = ck ? parse(ck.may_contain, []) : [];
    return {
      item: it.id,
      name: it.name,
      category: it.category,
      category_name: cats[it.category] ? cats[it.category].name : '',
      category_sort: cats[it.category] ? cats[it.category].sort : 0,
      sort: it.sort,
      status: it.status,
      recipe: recipeOf[it.id] !== undefined,
      recipe_status: recipeOf[it.id] || '',
      codes: codes,
      contains: contains,
      options: opt,
      may: may,
      other: contains.concat(may).filter((c) => !known[c]),
      checked: ck ? { by: ck.checked_by, at: ck.checked_at, note: ck.note, changed: !sameSet(parse(ck.codes, []), contains) } : null,
    };
  });
  rows.sort((a, b) => a.category_sort - b.category_sort || (a.category_name < b.category_name ? -1 : a.category_name > b.category_name ? 1 : 0) || a.sort - b.sort || (a.name < b.name ? -1 : 1));
  return { list: listId, allergens: allergens, rows: rows };
}

function matrixOp(ctx, p) {
  const util = u();
  const o = S().outletOf(ctx, p);
  const m = matrix(ctx.app, o.id, { drafts: util.bool(p, 'drafts', false) });
  return Object.assign({ outlet: o.id, outlet_name: o.getString('name'), counts: { items: m.rows.length, checked: m.rows.filter((r) => r.checked !== null && !r.checked.changed).length, changed: m.rows.filter((r) => r.checked !== null && r.checked.changed).length, no_recipe: m.rows.filter((r) => !r.recipe).length } }, m);
}

/** allergens.check: a manager signs off one item's allergens as they are now, with what it may contain. */
function checkOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const o = S().outletOf(ctx, p);
  const itemId = util.req(p, 'item');
  const m = matrix(app, o.id, { drafts: true });
  const row = m.rows.find((r) => r.item === itemId);
  if (row === undefined) throw util.fail(404, 'No such menu item sold at this outlet.', 'not_found', { param: 'item' });
  const may = util.list(p, 'may_contain');
  const codes = {};
  for (const a of m.allergens) codes[a.code] = true;
  if (may !== undefined) for (const c of may) if (!codes[String(c)]) throw util.fail(400, 'may_contain codes come from the outlet allergen list (' + m.list + '): ' + m.allergens.map((a) => a.code).join(', '), 'invalid_param', { param: 'may_contain' });
  let rec = util.findOne(app, 'allergen_checks', 'outlet = {:o} && item = {:i}', { o: o.id, i: itemId });
  const before = rec !== null ? { codes: util.jsonOf(rec, 'codes', []), may_contain: util.jsonOf(rec, 'may_contain', []), checked_by: rec.getString('checked_by') } : null;
  if (rec === null) {
    rec = util.newRecord(app, 'allergen_checks');
    rec.set('outlet', o.id);
    rec.set('item', itemId);
  }
  rec.set('codes', row.contains);
  if (may !== undefined) rec.set('may_contain', may.map(String).filter((c, i, a) => a.indexOf(c) === i));
  else if (before === null) rec.set('may_contain', []);
  rec.set('checked_by', S().who(ctx).name);
  rec.set('checked_at', util.nowIso());
  const note = util.text(p, 'note', 300, undefined);
  if (note !== undefined) rec.set('note', note);
  app.save(rec);
  ctx.auditInfo = { collection: 'allergen_checks', record: rec.id, summary: 'Checked the allergens of ' + row.name + ': ' + (row.contains.length > 0 ? row.contains.join(', ') : 'none'), before: before, after: { codes: row.contains, may_contain: util.jsonOf(rec, 'may_contain', []) }, outlet: o.id };
  return matrix(app, o.id, { drafts: true }).rows.find((r) => r.item === itemId);
}

/** allergens.export: the matrix as CSV (Y contains, M may contain, O in an option). */
function exportOp(ctx, p) {
  const util = u();
  const o = S().outletOf(ctx, p);
  const m = matrix(ctx.app, o.id, {});
  const out = [['Category', 'Item'].concat(m.allergens.map((a) => a.name)).concat(['Other', 'Checked by', 'Checked at'])];
  for (const r of m.rows) out.push([r.category_name, r.name].concat(m.allergens.map((a) => (r.codes[a.code] !== undefined ? 'Y' : r.may.indexOf(a.code) >= 0 ? 'M' : r.options[a.code] !== undefined ? 'O' : ''))).concat([r.other.join(' '), r.checked ? r.checked.by : '', r.checked ? r.checked.at : '']));
  const csv = util.csvText(out);
  const file = 'allergens-' + util.slug(o.getString('name')) + '-' + S().clock(ctx.app, o.id).local.day + '.csv';
  L('lib_audit').write(ctx, { op: 'allergens.export', collection: 'allergen_checks', summary: 'Exported the allergen matrix of ' + o.getString('name'), outlet: o.id });
  if (ctx.e === null || ctx.e === undefined) return { file: file, csv: csv };
  ctx.e.response.header().set('Content-Disposition', 'attachment; filename="' + file + '"');
  ctx.e.response.header().set('Content-Type', 'text/csv; charset=utf-8');
  ctx.e.response.header().set('Cache-Control', 'no-store');
  ctx.e.string(200, csv);
  return { __streamed: true };
}

module.exports = { matrix: matrix, matrixOp: matrixOp, checkOp: checkOp, exportOp: exportOp };
