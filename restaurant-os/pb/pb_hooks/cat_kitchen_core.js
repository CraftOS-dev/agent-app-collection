/**
 * Catalog: the kitchen (station screens, the expo, the back office). Your
 * AI agent reads everything; every action is for people and kitchen
 * screens (to 86 an item, propose it with eighty-six.set).
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
const B = (desc) => ({ type: 'boolean', desc: desc });
const OUTLET = S('Outlet id, name or code (default the current one)');
const STATION = S('Station id or name (empty: every station)');
const VIEW = S('station (default) or expo', { enum: ['station', 'expo'] });
const ORDER = { check: S('Check id'), number: N("Order number today (instead of check)"), outlet: OUTLET };

module.exports = [
  { name: 'kitchen.board', method: 'GET', fn: 'lib_kitchen_read.boardOp', perm: 'kitchen:view', device: true, agent: 'allow', effect: 'read', desc: 'A station screen in one read: open tickets (rush, then oldest first) with items and ages, all-day counts, today. view expo: orders by station.', params: { outlet: OUTLET, station: STATION, view: VIEW, rush: B('Rush tickets only') } },
  { name: 'kitchen.all-day', method: 'GET', fn: 'lib_kitchen_read.allDayOp', perm: 'kitchen:view', device: true, agent: 'allow', effect: 'read', desc: 'All-day counts by item at a station: fired (sent, not done) and held (on checks, not sent).', params: { outlet: OUTLET, station: STATION } },
  { name: 'kitchen.recent', method: 'GET', fn: 'lib_kitchen_read.recentOp', perm: 'kitchen:view', device: true, agent: 'allow', effect: 'read', desc: 'The last 10 bumped tickets of a station, or with view expo the last 10 ready orders today.', params: { outlet: OUTLET, station: STATION, view: VIEW } },
  { name: 'kitchen.ticket', method: 'GET', fn: 'lib_kitchen_read.ticketOp', perm: 'kitchen:view', device: true, agent: 'allow', effect: 'read', desc: 'One ticket with its items, as the printed chit shows it.', params: { ticket: S('Ticket id', { required: true }) } },
  { name: 'kitchen.check', method: 'GET', fn: 'lib_kitchen_read.checkOp', perm: 'kitchen:view|register:view|service:view', device: true, agent: 'allow', effect: 'read', desc: "One check in the kitchen: ready or not, items done per station, the order's state and its tickets.", params: { check: S('Check id', { required: true }) } },
  { name: 'kitchen.overview', method: 'GET', fn: 'lib_kitchen_read.overviewOp', perm: 'kitchen:view', device: true, agent: 'allow', effect: 'read', desc: 'Every station at a glance: open, late, oldest, items cooking, done today and average ticket time, screens online; the order board.', params: { outlet: OUTLET } },
  { name: 'kitchen.times', method: 'GET', fn: 'lib_kitchen_read.timesOp', perm: 'kitchen:view|reports:view', agent: 'allow', effect: 'read', desc: 'Ticket times (fired to bumped) by station and by hour over trading days: count, average, median, 90th percentile, longest.', params: { outlet: OUTLET, from: S('First day YYYY-MM-DD (default today)'), to: S('Last day (at most 92 days)') } },
  { name: 'kitchen.settings', method: 'GET', fn: 'lib_kitchen_read.settingsOp', perm: 'kitchen:view', device: true, agent: 'allow', effect: 'read', desc: 'Kitchen settings of an outlet with its stations and ticket colour minutes.', params: { outlet: OUTLET } },
  { name: 'kitchen.done-item', method: 'POST', fn: 'lib_kitchen_ops.doneItem', perm: 'kitchen:edit', device: true, agent: 'deny', effect: 'write', desc: 'Mark one item done (done false: cooking again). A line done at every station goes ready.', params: { item: S('Kitchen item id', { required: true }), done: B('false puts it back') } },
  { name: 'kitchen.bump', method: 'POST', fn: 'lib_kitchen_ops.bump', perm: 'kitchen:edit', device: true, agent: 'deny', effect: 'write', desc: 'Bump a ticket: every item done, off the screen. Safe to repeat.', params: { ticket: S('Ticket id', { required: true }) } },
  { name: 'kitchen.recall', method: 'POST', fn: 'lib_kitchen_ops.recall', perm: 'kitchen:edit', device: true, agent: 'deny', effect: 'write', desc: "Put a bumped ticket back on the screen, or every bumped ticket of an order's last round.", params: Object.assign({ ticket: S('Ticket id') }, ORDER) },
  { name: 'kitchen.rush', method: 'POST', fn: 'lib_kitchen_ops.rush', perm: 'kitchen:edit', device: true, agent: 'deny', effect: 'write', desc: "Rush an order: its open tickets go first on every screen. rush false takes it off.", params: Object.assign({ ticket: S('A ticket of the order'), rush: B('false takes it off') }, ORDER) },
  { name: 'kitchen.start-now', method: 'POST', fn: 'lib_kitchen_ops.startNow', perm: 'kitchen:edit', device: true, agent: 'deny', effect: 'write', desc: 'Start paced items of a ticket or an order now instead of at their time.', params: Object.assign({ ticket: S('Ticket id') }, ORDER) },
  { name: 'kitchen.printed', method: 'POST', fn: 'lib_kitchen_ops.printed', perm: 'kitchen:edit', device: true, agent: 'deny', effect: 'write', desc: "A screen prints a ticket's chit; print true only for the first to ask.", params: { ticket: S('Ticket id', { required: true }) } },
  { name: 'kitchen.ready', method: 'POST', fn: 'lib_kitchen_ops.ready', perm: 'kitchen:edit', device: true, agent: 'deny', effect: 'write', desc: "The expo's Ready: bump the order everywhere, mark its food served, show the number Ready on the order board.", params: ORDER },
  { name: 'kitchen.settings-save', method: 'POST', fn: 'lib_kitchen_ops.settingsSave', perm: 'kitchen:full', agent: 'deny', effect: 'write', desc: 'Save kitchen settings: ready_by, serve_on_bump, board_dwell_min, board_modes, chime, show_dish_allergens.', params: { outlet: OUTLET, ready_by: S('stations or expo', { enum: ['stations', 'expo'] }), serve_on_bump: B('Bump marks food served'), board_dwell_min: N('Minutes a ready number stays on the board (1 to 60)'), board_modes: S('JSON list of the order types shown on the board: dine_in, takeaway, delivery, counter, tab, online, qr, e.g. ["counter","takeaway","online"]'), chime: B('Sound for new tickets'), show_dish_allergens: B('Show the allergens of each dish on tickets (guest allergies always show)') } },
];
