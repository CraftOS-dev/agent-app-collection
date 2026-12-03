/**
 * Catalog: stock reports. Actual against theoretical variance between two
 * counts, and menu engineering per category (a person asks your AI agent
 * to review a dish; your AI agent leaves its review with engineering.note
 * and proposes price changes through items.change).
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const OUTLET = S('Outlet id, name or code (default the current one)');

module.exports = [
  { name: 'variance.report', method: 'GET', fn: 'lib_agent_views.varianceReport', perm: 'stock:view', effect: 'read', desc: 'Actual against theoretical between two posted counts (default the last two): per item and category, theoretical, waste, variance, the cap and what is left after it, food cost of sales, top and bottom 15. Your AI agent gets the top items by absolute variance and the rest summed (--limit, --all).', params: { outlet: OUTLET, from_count: S('Opening count id'), to_count: S('Closing count id'), show: S('transactions (default), counted or all', { enum: ['transactions', 'counted', 'all'] }), limit: { type: 'number', desc: 'Items your AI agent gets (default 10)' }, all: { type: 'boolean', desc: 'true: every item in full' } } },
  { name: 'engineering.report', method: 'GET', fn: 'lib_stock_reports.engineeringOp', perm: 'stock:view|menu:view', effect: 'read', desc: 'Menu engineering per category over a period (default 30 days): units sold, mix, net price, plate cost, contribution margin, popularity threshold 70% of 1/n, average margin, Star, Plowhorse, Puzzle or Dog.', params: { outlet: OUTLET, from: S('From day YYYY-MM-DD'), to: S('To day YYYY-MM-DD'), category: S('Menu category id') } },
  { name: 'engineering.ask', method: 'POST', fn: 'lib_stock_reports.askOp', perm: 'stock:edit|menu:edit', agent: 'deny', effect: 'write', desc: 'Ask your AI agent to review one dish (price, recipe, place on the menu); one ask at a time.', params: { item: S('Menu item id', { required: true }), outlet: OUTLET, note: S('What to look at') } },
  { name: 'engineering.note', method: 'POST', fn: 'lib_stock_reports.noteOp', perm: 'stock:edit|menu:edit', agent: 'allow', effect: 'write', desc: 'Your AI agent leaves its review of a dish (shown on the matrix).', params: { item: S('Menu item id', { required: true }), note: S('The review in a few sentences', { required: true }) } },
];
