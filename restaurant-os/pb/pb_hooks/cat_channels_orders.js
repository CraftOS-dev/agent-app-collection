/**
 * Catalog: orders from every channel in one list. Accepting, rejecting and
 * handing over are for people and devices (plain code tells the platform);
 * your AI agent reads them and may key in an order from a tablet or the
 * phone as a draft for a person.
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
const B = (desc) => ({ type: 'boolean', desc: desc });
const OUTLET = S('Outlet id, name or code (default the current one)');
const ORDER = S('Channel order id (channel-orders.list)', { required: true });
const READ = 'channels:view|register:view|kitchen:view';
const ACT = 'channels:edit|register:edit|kitchen:edit';

module.exports = [
  { name: 'channel-orders.list', method: 'GET', fn: 'lib_channels_orders.listOp', perm: READ, device: true, effect: 'read', desc: 'Orders of every channel: live (new to ready), done today, or all of a day.', params: { outlet: OUTLET, show: S('Which', { enum: ['live', 'done', 'all'] }), day: S('YYYY-MM-DD (default today)'), channel: S('One channel'), limit: N('At most') } },
  { name: 'channel-orders.get', method: 'GET', fn: 'lib_channels_orders.getOp', perm: READ, device: true, effect: 'read', desc: 'One order: what the platform sent, its check, status history, problems.', params: { order: ORDER } },
  { name: 'channel-orders.incoming', method: 'GET', fn: 'lib_channels_orders.incomingOp', perm: READ, device: true, effect: 'read', desc: 'What needs a person now: new orders, table calls, cancelled orders with an open check.', params: { outlet: OUTLET } },
  { name: 'channel-orders.accept', method: 'POST', fn: 'lib_channels_orders.accept', perm: ACT, device: true, agent: 'deny', effect: 'write', desc: 'Accept a new order (with the minutes quoted).', params: { order: ORDER, prep_min: N('Minutes until ready') } },
  { name: 'channel-orders.reject', method: 'POST', fn: 'lib_channels_orders.reject', perm: ACT, device: true, agent: 'deny', effect: 'write', desc: 'Reject a new order; its check is voided.', params: { order: ORDER, reason: S('Why', { enum: ['busy', 'closed', 'item_unavailable', 'too_far', 'other'] }), note: S('More words') } },
  { name: 'channel-orders.ready', method: 'POST', fn: 'lib_channels_orders.ready', perm: ACT, device: true, agent: 'deny', effect: 'write', desc: 'Mark an order ready by hand.', params: { order: ORDER } },
  { name: 'channel-orders.done', method: 'POST', fn: 'lib_channels_orders.done', perm: ACT, device: true, agent: 'deny', effect: 'write', desc: 'Handed over or delivered; a platform-paid check closes with the channel tender.', params: { order: ORDER, status: S('Which', { enum: ['picked_up', 'delivered'] }) } },
  { name: 'channel-orders.printed', method: 'POST', fn: 'lib_channels_orders.printed', perm: ACT, device: true, agent: 'deny', effect: 'write', desc: 'The order ticket was printed.', params: { order: ORDER } },
  {
    name: 'channel-orders.add',
    method: 'POST',
    fn: 'lib_channels_orders.add',
    perm: 'channels:edit|register:edit',
    device: true,
    effect: 'write',
    desc: 'Key in an order from a platform tablet or the phone. From your AI agent it is a draft a person sends.',
    params: {
      channel: S('Channel id', { required: true }),
      lines: S('JSON list [{item: menu item id, qty, mods: [{option: option id}], note}], e.g. [{"item":"<item id>","qty":2,"mods":[{"option":"<option id>"}],"note":"no ice"}]', { required: true }),
      external_id: S('Order id at the platform'),
      display_id: S('Order number shown'),
      mode: S('Delivery or pickup', { enum: ['delivery', 'pickup'] }),
      name: S('Customer name'),
      phone: S('Customer phone'),
      note: S('Note'),
      due_at: S('Timestamp when wanted (empty = now)'),
      paid: B('Paid to the platform (default true)'),
    },
  },
];
