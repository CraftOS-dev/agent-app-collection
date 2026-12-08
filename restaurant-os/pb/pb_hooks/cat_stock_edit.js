/**
 * Catalog: changing stock items. New items, changes and manual adjustments
 * are proposals from your AI agent (kind stock); archiving, imports and the
 * settings are for people.
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
const B = (desc) => ({ type: 'boolean', desc: desc });
const OUTLET = S('Outlet id, name or code (default the current one)');
const UNDO = 'lib_stock_undo.restore';

const FIELDS = {
  name: S('Name'),
  kind: S('ingredient, prep (made in house), packaging, drink or other', { enum: ['ingredient', 'prep', 'packaging', 'drink', 'other'] }),
  category: S('Category (produce, meat, dairy, dry goods, beverages)'),
  count_unit: S('The unit you count in: kg, g, l, ml, each, or a pack name such as bottle'),
  units: S('JSON list of other units: [{"name":"case","to_count":12}] (one case is 12 count units)'),
  density: N('Grams per millilitre, to convert weight and volume'),
  yield_pct: N('Usable share after trim on receipt, 1 to 100 (raises the cost)'),
  cost: S('Cost per count unit in major units, e.g. 1.20', { money: true }),
  price: S('A pack price in major units (with per_qty and per_unit), e.g. 30.00', { money: true }),
  per_qty: N('How much the pack price buys, e.g. 25'),
  per_unit: S('Unit of per_qty, e.g. kg'),
  storage: S('Storage area (walk-in, dry, freezer, bar)'),
  allergens: S('JSON list of allergen codes of the outlet list, e.g. ["milk"]'),
  notes: S('Notes'),
  auto86: B('86 the dishes using it at an outlet when it runs out there'),
  outlet: OUTLET,
  par: N('Par at the outlet (count units)'),
  reorder_at: N('Reorder point at the outlet (count units)'),
};

module.exports = [
  {
    name: 'stock-edit.add',
    method: 'POST',
    fn: 'lib_stock_items.addOp',
    perm: 'stock:edit',
    agent: 'propose',
    kind: 'stock',
    effect: 'write',
    preview: 'lib_stock_items.previewAdd',
    undo: UNDO,
    desc: 'Add a stock item with its count unit, optional cost (per unit or a pack price), par and supplier. From your AI agent it is a proposal.',
    params: Object.assign({}, FIELDS, { name: S('Name', { required: true }), count_unit: S('Count unit: kg, g, l, ml, each or a pack name', { required: true }), supplier: S('Supplier id or name to link'), pack: S('Supplier pack name, e.g. Bag 25 kg'), pack_qty: N('Count units in one supplier pack'), pack_unit: S('Unit of pack_qty'), supplier_price: S('Supplier price per pack in major units', { money: true }), sku: S('Supplier code') }),
  },
  { name: 'stock-edit.update', method: 'POST', fn: 'lib_stock_items.updateOp', perm: 'stock:edit', agent: 'propose', kind: 'stock', effect: 'write', preview: 'lib_stock_items.previewUpdate', undo: UNDO, desc: 'Change a stock item (only the fields given); par and reorder point apply at the outlet given. From your AI agent it is a proposal.', params: Object.assign({ item: S('Stock item id or name', { required: true }), clear_par: B('Remove par and reorder point at the outlet') }, FIELDS) },
  { name: 'stock-edit.archive', method: 'POST', fn: 'lib_stock_items.archiveOp', perm: 'stock:edit', agent: 'deny', effect: 'write', desc: 'Archive a stock item (kept for history; stock.items archived true lists them).', params: { item: S('Stock item id or name', { required: true }) } },
  { name: 'stock-edit.restore', method: 'POST', fn: 'lib_stock_items.restoreOp', perm: 'stock:edit', agent: 'deny', effect: 'write', desc: 'Bring an archived stock item back.', params: { item: S('Stock item id or name', { required: true }) } },
  { name: 'stock-edit.adjust', method: 'POST', fn: 'lib_stock_items.adjustOp', perm: 'stock:edit', agent: 'propose', kind: 'stock', effect: 'write', preview: 'lib_stock_items.previewAdjust', desc: 'Change the stock of an item at an outlet by a quantity with a reason (a correction, a found case). From your AI agent it is a proposal.', params: { item: S('Stock item id or name', { required: true }), qty: N('The change: positive adds, negative takes away', { required: true }), unit: S('Unit of qty (default the count unit)'), reason: S('What happened', { required: true }), outlet: OUTLET } },
  { name: 'stock-edit.shelf-order', method: 'POST', fn: 'lib_stock_items.shelfOrderOp', perm: 'stock:edit', agent: 'allow', effect: 'write', undo: UNDO, desc: 'Set the order items are counted in (shelf to sheet), optionally moving them to a storage area.', params: { items: S('JSON list of stock item ids in shelf order, e.g. ["<stock item id>","<stock item id>"]', { required: true }), storage: S('Storage area for these items') } },
  { name: 'stock-edit.import', method: 'POST', fn: 'lib_stock_items.importOp', perm: 'stock:full', agent: 'deny', effect: 'write', bodyLimit: 600000, desc: 'Import stock items from CSV (columns name, count_unit, kind, category, cost, storage, par, reorder_at, supplier, pack, pack_qty, price, sku, allergens). dry_run checks without keeping. Answers a batch id for undo.', params: { csv: S('The CSV text', { required: true }), dry_run: B('Check only'), outlet: OUTLET } },
  { name: 'stock-edit.import-undo', method: 'POST', fn: 'lib_stock_items.importUndoOp', perm: 'stock:full', agent: 'deny', effect: 'write', desc: 'Remove the items of an import that nothing has used since (moves or recipes keep an item).', params: { batch: S('The batch id an import answered', { required: true }) } },
  { name: 'stock-edit.settings', method: 'POST', fn: 'lib_stock_items.settingsSaveOp', perm: 'stock:full', agent: 'deny', effect: 'write', desc: 'Stock settings: price alert threshold, margin drift threshold, variance caps per category, refund reasons that put stock back.', params: { price_alert_pct: N('Alert when an invoice price moves this percent or more'), margin_drift_pct: N('Margin drop in points that asks for a menu review (with the switch on)'), variance_caps: S('JSON {"<category>": basis points, "*": for the rest}, e.g. {"*":200,"Meat":100}'), refund_return: S('JSON list of refund reason codes whose refunds put stock back, e.g. ["wrong_item"]'), refund_unopened_back: { type: 'boolean', desc: 'The refund dialog starts with Back to stock ticked for unopened goods (a can, a bottle sold as it is)' } } },
];
