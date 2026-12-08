/// <reference path="../pb_data/types.d.ts" />
/**
 * What a modifier option takes from stock (an extra shot, a side of fries):
 * a stock item and how much (in any unit that converts to its count unit),
 * or a prep or base recipe and how many of its batches. Kept on the option
 * (modifier_options.stock json { stock_item, recipe, qty, unit }) and
 * depleted with the sale line it was chosen on, like a set-meal part
 * (lib_stock.onSale; refunds return it with the line). An option that
 * stands for a menu item (a set-meal part) depletes through that item's
 * recipe instead.
 *
 *   recipes.options       every option with what it uses
 *   recipes.option-save   link an option to a stock item or a recipe, or clear it
 *                         (from your AI agent a proposal, kind stock)
 *   stock.refund-lines    for the register's refund dialog: which lines of a
 *                         sale took stock and which are unopened goods (one
 *                         drink, packaging or other item in whole count units:
 *                         a can, a bottle sold as it is), with the stock
 *                         settings that decide the "Back to stock" default
 *   usesOf(app, optionIds) -> { <option id>: link }   (onSale)
 */

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}

/** A stored link as { stock_item, recipe, qty, unit }, or null. */
function linkOf(v) {
  let x = v;
  if (typeof x === 'string') {
    try {
      x = x === '' ? null : JSON.parse(x);
    } catch {
      x = null;
    }
  }
  if (!x || typeof x !== 'object') return null;
  const qty = Number(x.qty);
  if (!(qty > 0) || (!x.stock_item && !x.recipe)) return null;
  return { stock_item: String(x.stock_item || ''), recipe: String(x.recipe || ''), qty: qty, unit: String(x.unit || '') };
}

/** The links of these options (one query): { <option id>: link }. */
function usesOf(app, ids) {
  const out = {};
  const list = ids.filter((x, i) => typeof x === 'string' && /^[a-z0-9]{15}$/.test(x) && ids.indexOf(x) === i);
  for (let i = 0; i < list.length; i += 100) {
    const part = list.slice(i, i + 100);
    const bind = {};
    const marks = part.map((k, j) => {
      bind['o' + j] = k;
      return '{:o' + j + '}';
    });
    // An option made before stock links existed has NULL there.
    for (const r of u().rows(app, "SELECT id, COALESCE(stock, '') AS stock, COALESCE(item, '') AS item FROM modifier_options WHERE id IN (" + marks.join(',') + ')', { id: '', stock: '', item: '' }, bind)) {
      if (r.item !== '') continue; // a set-meal part depletes through its item's recipe
      const l = linkOf(r.stock);
      if (l !== null) out[r.id] = l;
    }
  }
  return out;
}

/** A link in words for people: "18 g Coffee beans", "1 batch of Pesto". */
function words(app, l) {
  if (l === null) return '';
  const util = u();
  if (l.stock_item !== '') {
    const it = util.byId(app, 'stock_items', l.stock_item);
    return L('lib_stock_units').q(l.qty) + ' ' + (l.unit || (it !== null ? it.getString('count_unit') : '')) + ' ' + (it !== null ? it.getString('name') : l.stock_item);
  }
  const r = util.byId(app, 'recipes', l.recipe);
  return L('lib_stock_units').q(l.qty) + ' x ' + (r !== null ? r.getString('name') || 'recipe' : l.recipe);
}

function view(app, l, names) {
  if (l === null) return null;
  return Object.assign({}, l, { name: l.stock_item !== '' ? names.items[l.stock_item] || '' : names.recipes[l.recipe] || '' });
}

/** recipes.options: every modifier option with what it takes from stock (a set-meal part names its item). */
function optionsOp(ctx) {
  const util = u();
  const app = ctx.app;
  const names = { items: {}, recipes: {} };
  for (const r of util.rows(app, 'SELECT id, name FROM stock_items', { id: '', name: '' })) names.items[r.id] = r.name;
  for (const r of util.rows(app, "SELECT r.id AS id, COALESCE(NULLIF(r.name, ''), s.name, '') AS name FROM recipes r LEFT JOIN stock_items s ON s.id = r.stock_item WHERE r.kind != 'dish'", { id: '', name: '' })) names.recipes[r.id] = r.name;
  const rows = util.rows(
    app,
    'SELECT o.id AS id, o.name AS name, COALESCE(o.stock, \'\') AS stock, COALESCE(o.item, \'\') AS item, COALESCE(mi.name, \'\') AS item_name, g.id AS grp, g.name AS group_name, g.sort AS gsort, o.sort AS sort FROM modifier_options o JOIN modifier_groups g ON g.id = o.[[group]] LEFT JOIN menu_items mi ON mi.id = o.item ORDER BY g.sort, g.name, o.sort, o.name',
    { id: '', name: '', stock: '', item: '', item_name: '', grp: '', group_name: '', gsort: 0, sort: 0 },
  );
  return {
    options: rows.map((r) => ({ option: r.id, name: r.name, group: r.grp, group_name: r.group_name, part_of: r.item !== '' ? { item: r.item, name: r.item_name } : null, uses: r.item !== '' ? null : view(app, linkOf(r.stock), names) })),
  };
}

/** Read and check the params of a link: { option record, link (null to clear) }. */
function readLink(ctx, p) {
  const util = u();
  const app = ctx.app;
  const id = util.req(p, 'option');
  const opt = util.byId(app, 'modifier_options', id);
  if (opt === null) throw util.fail(404, 'No modifier option ' + id + '. Run recipes.options.', 'not_found', { param: 'option' });
  if (util.bool(p, 'clear', false)) return { opt: opt, link: null };
  if (opt.getString('item') !== '') throw util.fail(409, opt.getString('name') + ' stands for a menu item (a set-meal part): it uses that item\'s recipe.', 'part_option', { param: 'option' });
  const si = util.str(p, 'stock_item', '');
  const rc = util.str(p, 'recipe', '');
  if ((si === '') === (rc === '')) throw util.fail(400, 'Give stock_item (an ingredient) or recipe (a prep or base recipe), one of them.', 'missing_param', { param: 'stock_item' });
  const qty = util.num(p, 'qty', { min: 0 });
  if (qty === null || !(qty > 0)) throw util.fail(400, 'qty is how much one choice of the option uses (more than 0).', 'missing_param', { param: 'qty' });
  if (si !== '') {
    const it = L('lib_stock_items').itemRef(ctx, si, 'stock_item');
    const cx = L('lib_stock_cost').context(app, false);
    const item = cx.item(it.id);
    const unit = L('lib_stock_units').norm(util.str(p, 'unit', '') || it.getString('count_unit'));
    if (L('lib_stock_units').toCount(item, qty, unit) === null) throw util.fail(400, unit + ' does not convert to ' + it.getString('count_unit') + ' for ' + it.getString('name') + '. Units: ' + L('lib_stock_units').choices(item).join(', ') + '.', 'invalid_param', { param: 'unit' });
    return { opt: opt, link: { stock_item: it.id, recipe: '', qty: L('lib_stock_units').q(qty), unit: unit } };
  }
  const r = util.byId(app, 'recipes', rc);
  if (r === null || r.getString('kind') === 'dish') throw util.fail(404, 'No prep or base recipe ' + rc + '. Run recipes.list.', 'not_found', { param: 'recipe' });
  return { opt: opt, link: { stock_item: '', recipe: r.id, qty: L('lib_stock_units').q(qty), unit: 'batch' } };
}

/** recipes.option-save: what one choice of a modifier option takes from stock (or clear). */
function optionSaveOp(ctx, p) {
  const app = ctx.app;
  const x = readLink(ctx, p);
  const before = linkOf(x.opt.get('stock'));
  if (ctx.dryRun) return { option: x.opt.id };
  x.opt.set('stock', x.link);
  app.save(x.opt);
  const name = x.opt.getString('name');
  ctx.auditInfo = { collection: 'modifier_options', record: x.opt.id, summary: x.link === null ? name + ' takes nothing from stock now' : name + ' uses ' + words(app, x.link), before: { stock: before }, after: { stock: x.link } };
  return { option: x.opt.id, name: name, uses: x.link, words: words(app, x.link), undo: { option: x.opt.id, before: before } };
}

function previewOptionSave(ctx, p) {
  const app = ctx.app;
  const x = readLink(ctx, p);
  return { label: 'What ' + x.opt.getString('name') + ' takes from stock', target: 'modifier_options:' + x.opt.id, fields: [{ name: x.opt.getString('name'), before: words(app, linkOf(x.opt.get('stock'))) || 'nothing', after: words(app, x.link) || 'nothing' }], notes: [], risk: 'low' };
}

/** Undo (Activity, accepted proposals): the link it had before. */
function undoOptionSave(ctx, args) {
  const r = args && args.result && args.result.undo ? args.result.undo : null;
  if (r === null) throw u().fail(409, 'Nothing recorded to put back.', 'conflict');
  const opt = u().byId(ctx.app, 'modifier_options', r.option);
  if (opt === null) return { undone: false };
  opt.set('stock', r.before);
  ctx.app.save(opt);
  return { undone: true };
}

const RESALE_KINDS = ['drink', 'packaging', 'other'];

/** stock.refund-lines: what each line of a sale took from stock, and the default of "Back to stock". */
function refundLinesOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const ref = util.req(p, 'sale').trim();
  const s = util.byId(app, 'sales', ref) || util.findOne(app, 'sales', 'receipt_no = {:n}', { n: ref.toUpperCase() });
  if (s === null) throw util.fail(404, 'No sale ' + ref + '. Run sales.list.', 'not_found', { param: 'sale' });
  L('lib_outlets').mustSee(ctx, s.getString('outlet'));
  const sold = util.jsonOf(s, 'lines', []) || [];
  const by = {};
  for (const m of L('lib_stock_ledger').movesOf(app, 'sales', s.id, 'sale')) (by[m.getString('ref_line')] = by[m.getString('ref_line')] || []).push(m);
  const kinds = {};
  const ids = [];
  for (const k of Object.keys(by)) for (const m of by[k]) if (ids.indexOf(m.getString('item')) < 0) ids.push(m.getString('item'));
  for (const id of ids) {
    const it = util.byId(app, 'stock_items', id);
    kinds[id] = it !== null ? it.getString('kind') : '';
  }
  const st = L('lib_stock').settings(app);
  return {
    sale: s.id,
    unopened_back: st.getBool('refund_unopened_back'),
    return_reasons: util.jsonOf(st, 'refund_return', []) || [],
    lines: sold.map((l) => {
      const ms = by[l.key] || [];
      const per = ms.length === 1 && Number(l.qty) > 0 ? -ms[0].getFloat('qty') / Number(l.qty) : 0;
      const whole = per >= 1 && Math.abs(per - Math.round(per)) < 1e-9;
      return { key: l.key, name: l.name, depleted: ms.length > 0, unopened: ms.length === 1 && whole && RESALE_KINDS.indexOf(kinds[ms[0].getString('item')]) >= 0 };
    }),
  };
}

module.exports = { refundLinesOp: refundLinesOp, linkOf: linkOf, usesOf: usesOf, words: words, optionsOp: optionsOp, optionSaveOp: optionSaveOp, previewOptionSave: previewOptionSave, undoOptionSave: undoOptionSave };
