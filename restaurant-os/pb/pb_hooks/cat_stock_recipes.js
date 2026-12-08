/**
 * Catalog: recipes and plate cost. Your AI agent writes drafts directly
 * (recipes.save); a live recipe changes through recipes.change and goes
 * live through recipes.publish (both proposals, kind stock); deleting is
 * for people.
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
const OUTLET = S('Outlet id, name or code (default the current one), for the price and margin');
const UNDO = 'lib_stock_undo.restore';

const TARGET = {
  item: S('Menu item id or name (a dish)'),
  stock_item: S('Stock item id or name (a prep item made in house)'),
  recipe: S('Recipe id'),
  name: S('Name of a base recipe (a sub-recipe that is not stocked)'),
};
const BODY = {
  lines: S('JSON list: [{"stock_item":"<id>","qty":0.18,"unit":"kg"}, {"recipe":"<sub-recipe id>","qty":0.05,"unit":"l"}, {"name":"Basil","qty":5,"unit":"g"}]; yield_pct on a line is prep loss (raw = qty / yield)'),
  yield_qty: N('Portions (a dish) or how much one batch makes (prep, base)'),
  yield_unit: S('Unit of yield_qty for prep and base recipes (kg, l, portion)'),
  cooking_yield_pct: N('Weight after cooking in percent of raw (weight only, never cost)'),
  note: S('Method or notes'),
  outlet: OUTLET,
};

module.exports = [
  { name: 'recipes.list', method: 'GET', fn: 'lib_stock_recipes.listOp', perm: 'stock:view|menu:view', effect: 'read', desc: 'Dishes with plate cost, net price, margin and whether costs are missing (and dishes without a recipe), prep recipes and base recipes.', params: { outlet: OUTLET, q: S('Search a name') } },
  { name: 'recipes.get', method: 'GET', fn: 'lib_stock_recipes.getOp', perm: 'stock:view|menu:view', effect: 'read', desc: 'One recipe with its cost per line (missing costs and conversions flagged), cost per portion, margin and the allergens it rolls up. Give item, stock_item or recipe.', params: Object.assign({}, TARGET, { outlet: OUTLET }) },
  { name: 'recipes.preview', method: 'GET', fn: 'lib_stock_recipes.previewOp', perm: 'stock:view|menu:view', effect: 'read', desc: 'The cost, margin and allergens of recipe lines without saving them (the builder calls it as you type).', params: Object.assign({}, TARGET, BODY) },
  { name: 'recipes.save', method: 'POST', fn: 'lib_stock_recipes.saveOp', perm: 'stock:edit', agent: 'allow', effect: 'write', undo: UNDO, desc: 'Write a recipe (lines replace the list). People save it live (it depletes stock) or as a draft; your AI agent saves drafts only. Lines may name an ingredient not in stock yet.', params: Object.assign({}, TARGET, BODY, { status: S('draft or live (people)', { enum: ['draft', 'live'] }) }) },
  { name: 'recipes.change', method: 'POST', fn: 'lib_stock_recipes.changeOp', perm: 'stock:edit', agent: 'propose', kind: 'stock', effect: 'write', preview: 'lib_stock_recipes.previewChange', undo: UNDO, desc: 'Change a live recipe. From your AI agent it is a proposal showing the cost before and after.', params: Object.assign({ recipe: S('Recipe id', { required: true }) }, BODY) },
  { name: 'recipes.publish', method: 'POST', fn: 'lib_stock_recipes.publishOp', perm: 'stock:edit', agent: 'propose', kind: 'stock', effect: 'write', preview: 'lib_stock_recipes.previewPublish', undo: UNDO, desc: 'Put a draft recipe live (sales deplete stock from then on). From your AI agent it is a proposal.', params: { recipe: S('Recipe id', { required: true }) } },
  { name: 'recipes.delete', method: 'POST', fn: 'lib_stock_recipes.deleteOp', perm: 'stock:edit', agent: 'deny', effect: 'write', destructive: true, desc: 'Delete a recipe that no other recipe uses.', params: { recipe: S('Recipe id', { required: true }) } },
  { name: 'recipes.ask', method: 'POST', fn: 'lib_stock_recipes.askOp', perm: 'stock:edit|menu:edit', agent: 'deny', effect: 'write', desc: 'Cost this dish: ask your AI agent to draft the recipe of a menu item (one ask at a time).', params: { item: S('Menu item id', { required: true }), note: S('What to know (portion sizes, a source)') } },
];
