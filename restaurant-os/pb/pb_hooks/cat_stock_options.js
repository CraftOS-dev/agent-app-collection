/**
 * Catalog: what modifier options take from stock (an extra shot, a side),
 * depleted with the sale line like a set-meal part, and what a refund can
 * put back. From your AI agent a link is a proposal (kind stock).
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
const B = (desc) => ({ type: 'boolean', desc: desc });

module.exports = [
  { name: 'recipes.options', method: 'GET', fn: 'lib_stock_options.optionsOp', perm: 'stock:view|menu:view', effect: 'read', desc: 'Every modifier option with what one choice of it takes from stock (a stock item and how much, or batches of a prep or base recipe); a set-meal part names the menu item whose recipe it uses.', params: {} },
  {
    name: 'recipes.option-save',
    method: 'POST',
    fn: 'lib_stock_options.optionSaveOp',
    perm: 'stock:edit',
    agent: 'propose',
    kind: 'stock',
    effect: 'write',
    preview: 'lib_stock_options.previewOptionSave',
    undo: 'lib_stock_options.undoOptionSave',
    desc: 'What one choice of a modifier option takes from stock: a stock item with qty and unit, or a prep or base recipe with qty in batches; clear true takes the link off. Sales deplete it with the line. From your AI agent a proposal.',
    params: { option: S('Modifier option id (recipes.options)', { required: true }), stock_item: S('Stock item id or name'), recipe: S('Prep or base recipe id'), qty: N('How much one choice uses (unit for a stock item, batches for a recipe)'), unit: S('Unit of qty for a stock item (default its count unit)'), clear: B('Take the link off') },
  },
  { name: 'stock.refund-lines', method: 'GET', fn: 'lib_stock_options.refundLinesOp', perm: 'register:edit|stock:view', device: true, effect: 'read', desc: "For a refund: which lines of a sale took stock, which are unopened goods (one drink, packaging or other item in whole count units), and the stock settings that decide the Back to stock default.", params: { sale: S('Sale id or receipt number', { required: true }) } },
];
