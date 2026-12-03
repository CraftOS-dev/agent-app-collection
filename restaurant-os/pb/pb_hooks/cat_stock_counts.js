/**
 * Catalog: the physical side of stock. Counts (your AI agent may start a
 * count, never enter or post one), waste (a proposal from your AI agent),
 * transfers between outlets (sending is a proposal from your AI agent) and
 * prep lists. Cooks log waste, count and mark prep from a phone or a
 * kitchen device with their own PIN.
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
const B = (desc) => ({ type: 'boolean', desc: desc });
const OUTLET = S('Outlet id, name or code (default the current one)');
const UNDO = 'lib_stock_undo.restore';
const COUNT = S('Count id', { required: true });
const HANDS = 'stock:edit|kitchen:edit';

module.exports = [
  { name: 'counts.list', method: 'GET', fn: 'lib_stock_counts.countsListOp', perm: 'stock:view|kitchen:edit', device: true, effect: 'read', desc: 'Counts of an outlet, newest first, with how many lines are counted.', params: { outlet: OUTLET, status: S('open, done or cancelled'), limit: N('At most') } },
  { name: 'counts.get', method: 'GET', fn: 'lib_stock_counts.countGetOp', perm: 'stock:view|kitchen:edit', device: true, effect: 'read', desc: 'A count sheet in shelf order: each line with its units, what was counted and (unless blind) what the books expect.', params: { count: COUNT } },
  { name: 'counts.start', method: 'POST', fn: 'lib_stock_counts.countStartOp', perm: 'stock:edit', device: true, agent: 'allow', effect: 'write', undo: UNDO, desc: 'Start a count sheet of the outlet items in shelf order (areas: storage names, empty for all). blind hides what the books expect from the counters.', params: { outlet: OUTLET, name: S('Name, e.g. Month end'), areas: S('JSON list of storage areas (the stock items\' storage names; empty: everything), e.g. ["Walk-in chiller","Dry store"]'), blind: B('Hide the expected quantities from the counters') } },
  { name: 'counts.enter', method: 'POST', fn: 'lib_stock_counts.countEnterOp', perm: HANDS, device: true, agent: 'deny', effect: 'write', desc: 'Counted quantities, saved as they are typed: several units add up (2 cases and 3 each, half a bottle); an empty parts list clears a line.', params: { count: COUNT, lines: S('JSON list: [{"stock_item":"<id>","parts":[{"unit":"case","qty":2},{"unit":"each","qty":3}]}]', { required: true }) } },
  { name: 'counts.post', method: 'POST', fn: 'lib_stock_counts.countPostOp', perm: 'stock:edit', device: true, agent: 'deny', effect: 'write', desc: 'Post a count: each counted line sets the stock to what was counted (a count move for the difference); lines left blank are not touched.', params: { count: COUNT } },
  { name: 'counts.cancel', method: 'POST', fn: 'lib_stock_counts.countCancelOp', perm: 'stock:edit', agent: 'deny', effect: 'write', desc: 'Cancel an open count (nothing changes in stock).', params: { count: COUNT } },
  { name: 'waste.list', method: 'GET', fn: 'lib_stock_counts.wasteListOp', perm: 'stock:view|kitchen:edit', device: true, effect: 'read', desc: 'Waste of a period (default the last 14 days) with its cost, totals by reason and by day.', params: { outlet: OUTLET, from: S('From day YYYY-MM-DD'), to: S('To day YYYY-MM-DD') } },
  { name: 'waste.log', method: 'POST', fn: 'lib_stock_counts.wasteLogOp', perm: HANDS, device: true, agent: 'propose', kind: 'stock', effect: 'write', preview: 'lib_stock_counts.previewWaste', desc: 'Log waste: a stock item (qty in a unit) or a dish (portions, through its recipe), with a reason. From your AI agent it is a proposal.', params: { item: S('Stock item id or name'), dish: S('Menu item id or name'), qty: N('How much', { required: true }), unit: S('Unit (default the count unit)'), reason: S('Why', { required: true, enum: ['spoiled', 'dropped', 'overcooked', 'returned', 'expired', 'other'] }), note: S('Note'), outlet: OUTLET } },
  { name: 'waste.remove', method: 'POST', fn: 'lib_stock_counts.wasteRemoveOp', perm: 'stock:edit', agent: 'deny', effect: 'write', desc: 'Remove a waste entry logged by mistake (its stock comes back).', params: { entry: S('Waste entry id', { required: true }) } },
  { name: 'transfers.list', method: 'GET', fn: 'lib_stock_counts.xferListOp', perm: 'stock:view', effect: 'read', desc: 'Transfers in and out of an outlet, newest first.', params: { outlet: OUTLET, limit: N('At most') } },
  { name: 'transfers.send', method: 'POST', fn: 'lib_stock_counts.xferSendOp', perm: 'stock:edit', agent: 'propose', kind: 'stock', effect: 'write', preview: 'lib_stock_counts.previewSend', desc: 'Send stock from this outlet to another (the other outlet confirms it). From your AI agent it is a proposal.', params: { outlet: S('Sending outlet (default the current one)'), to: S('Receiving outlet id, name or code', { required: true }), lines: S('JSON list: [{"item":"<id>","qty":2,"unit":"kg"}]', { required: true }), note: S('Note') } },
  { name: 'transfers.receive', method: 'POST', fn: 'lib_stock_counts.xferReceiveOp', perm: 'stock:edit', device: true, agent: 'deny', effect: 'write', desc: 'The receiving outlet confirms a transfer: the stock comes in at its cost.', params: { transfer: S('Transfer id', { required: true }) } },
  { name: 'transfers.cancel', method: 'POST', fn: 'lib_stock_counts.xferCancelOp', perm: 'stock:edit', agent: 'deny', effect: 'write', desc: 'Cancel a transfer not received yet (the stock goes back).', params: { transfer: S('Transfer id', { required: true }) } },
  { name: 'prep.today', method: 'GET', fn: 'lib_stock_counts.prepTodayOp', perm: 'stock:view|kitchen:view', device: true, effect: 'read', desc: "The day's prep list (saved, or worked out from par): each prep item with par, on hand, what to make and what is done.", params: { outlet: OUTLET, day: S('Day YYYY-MM-DD (default today)') } },
  { name: 'prep.make', method: 'POST', fn: 'lib_stock_counts.prepMakeOp', perm: HANDS, device: true, agent: 'allow', effect: 'write', undo: UNDO, desc: 'Save the prep list of a day from par (an existing list keeps what is done).', params: { outlet: OUTLET, day: S('Day YYYY-MM-DD (default today)') } },
  { name: 'prep.done', method: 'POST', fn: 'lib_stock_counts.prepDoneOp', perm: HANDS, device: true, agent: 'deny', effect: 'write', desc: 'A batch made: the prep item goes into stock at its recipe cost and its ingredients come out.', params: { list: S('Prep list id', { required: true }), item: S('Prep stock item id', { required: true }), qty: N('How much was made (default what was left to make)') } },
];
