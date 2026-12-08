/**
 * Catalog: stock reads. The overview, the items with on hand per outlet,
 * one item in full, the ledger, the reorder list, the settings and Home's
 * stock figures. Every read is open to your AI agent.
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
const B = (desc) => ({ type: 'boolean', desc: desc });
const OUTLET = S('Outlet id, name or code (default the current one)');

module.exports = [
  { name: 'stock.overview', method: 'GET', fn: 'lib_stock_reports.overviewOp', perm: 'stock:view', effect: 'read', desc: 'One read for the Stock place: stock value by day, the reorder list by supplier with a reason per line, top price movers, open counts, orders and invoices waiting.', params: { outlet: OUTLET, days: N('Days of the value trend (default 30)') } },
  {
    name: 'stock.items',
    method: 'GET',
    fn: 'lib_agent_views.stockItems',
    perm: 'stock:view',
    device: true,
    effect: 'read',
    desc: 'Stock items with count unit, cost per count unit, on hand here and per outlet, value, par, reorder point and whether it needs ordering.',
    params: { outlet: OUTLET, q: S('Search name or category'), kind: S('ingredient, prep, packaging, drink or other'), category: S('Category'), storage: S('Storage area'), below: B('Only items at or under their reorder point'), archived: B('Archived items instead'), limit: N('At most (default 500)'), offset: N('Skip') },
  },
  { name: 'stock.item', method: 'GET', fn: 'lib_stock_items.getOp', perm: 'stock:view', device: true, effect: 'read', desc: 'One stock item in full: units and conversions, yield, density, par per outlet, suppliers with pack prices, cost and price history, recent moves, recipes using it, the reorder suggestion.', params: { item: S('Stock item id or exact name', { required: true }), outlet: OUTLET } },
  { name: 'stock.moves', method: 'GET', fn: 'lib_stock_items.movesOp', perm: 'stock:view', effect: 'read', desc: 'The stock ledger, newest first: receipts, sales, waste, counts, transfers, prep and adjustments with quantity, value and who.', params: { item: S('Stock item id or name'), outlet: OUTLET, kind: S('receive, sale, waste, count, transfer_in, transfer_out, adjust, prep_make, prep_use or return'), from: S('From day YYYY-MM-DD'), to: S('To day YYYY-MM-DD'), limit: N('At most (default 100)') } },
  { name: 'stock.reorder', method: 'GET', fn: 'lib_stock_buy.reorderOp', perm: 'stock:view', effect: 'read', desc: 'What to order at an outlet, grouped by supplier: each item under its reorder point with the packs that bring it back to par and the reason in plain words.', params: { outlet: OUTLET } },
  { name: 'stock.settings', method: 'GET', fn: 'lib_stock_items.settingsOp', perm: 'stock:view', device: true, effect: 'read', desc: 'Stock settings (price alert and margin drift thresholds, variance caps per category, refund reasons that return stock), the standard units and the automatic switches.', params: {} },
  { name: 'stock.home', method: 'GET', fn: 'lib_stock_reports.homeOp', perm: 'stock:view', effect: 'read', desc: 'Home stock figures: theoretical food cost since the last count, actual food cost of the last counted period, and the top price movers.', params: { outlet: OUTLET } },
];
