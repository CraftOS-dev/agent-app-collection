/**
 * Catalog: the guests' own ordering pages, without a sign-in. Reached by the
 * outlet's public address (slug), the order's token or a table's QR token;
 * rate-limited per address. Your AI agent takes orders through
 * channel-orders.add and checks.open instead.
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
const B = (desc) => ({ type: 'boolean', desc: desc });
const SLUG = S('Public address of the outlet', { required: true });
const TOKEN = S('The order token', { required: true });
const QR = S('The table token', { required: true });
const CART = S('JSON list [{item, qty, mods: [{group, option, qty}], note}], e.g. [{"item":"<item id>","qty":1,"mods":[{"group":"<group id>","option":"<option id>","qty":1}],"note":""}]', { required: true });

module.exports = [
  { name: 'order.page', agent: 'deny', method: 'GET', fn: 'lib_channels_public.pageOp', perm: 'public', device: true, effect: 'read', desc: 'The ordering page of an outlet.', params: { slug: SLUG } },
  { name: 'order.quote', agent: 'deny', method: 'POST', fn: 'lib_channels_public.quoteOp', perm: 'public', device: true, effect: 'write', desc: 'A cart priced with every fee and the tax.', params: { slug: SLUG, cart: CART, mode: S('Mode', { enum: ['pickup', 'delivery'] }), postcode: S('Postcode'), lat: N('Latitude'), lng: N('Longitude') } },
  {
    name: 'order.place',
    agent: 'deny',
    method: 'POST',
    fn: 'lib_channels_public.placeOp',
    perm: 'public',
    device: true,
    effect: 'write',
    desc: 'A guest places an order.',
    params: { slug: SLUG, cart: CART, mode: S('Mode', { enum: ['pickup', 'delivery'] }), slot: S('Slot time or asap'), name: S('Name', { required: true }), phone: S('Phone'), email: S('Email'), address: S('Address'), postcode: S('Postcode'), lat: N('Latitude'), lng: N('Longitude'), payment: S('Payment', { enum: ['at_pickup', 'cash_on_delivery'] }), note: S('Note'), marketing_sms: B('Offers by text'), marketing_email: B('Offers by email'), expected_total: N('The total shown') },
  },
  { name: 'order.status', agent: 'deny', method: 'GET', fn: 'lib_channels_public.statusOp', perm: 'public', device: true, effect: 'read', desc: 'A guest reads their order.', params: { token: TOKEN } },
  { name: 'order.cancel', agent: 'deny', method: 'POST', fn: 'lib_channels_public.cancelOp', perm: 'public', device: true, effect: 'write', desc: 'A guest cancels before it is accepted.', params: { token: TOKEN } },
  { name: 'order.photo', agent: 'deny', method: 'GET', fn: 'lib_channels_public.photoOp', perm: 'public', device: true, effect: 'read', desc: 'The photo of an item on sale.', params: { item: S('Item id', { required: true }), slug: S('Public address'), table: S('Table token') } },
  { name: 'table.page', agent: 'deny', method: 'GET', fn: 'lib_channels_public.tablePageOp', perm: 'public', device: true, effect: 'read', desc: "The table's menu and check.", params: { token: QR } },
  { name: 'table.add', agent: 'deny', method: 'POST', fn: 'lib_channels_public.tableAddOp', perm: 'public', device: true, effect: 'write', desc: "Guests add items to the table's check.", params: { token: QR, lines: CART, name: S('Name') } },
  { name: 'table.call', agent: 'deny', method: 'POST', fn: 'lib_channels_public.tableCallOp', perm: 'public', device: true, effect: 'write', desc: 'Call the server or ask for the bill.', params: { token: QR, kind: S('Kind', { enum: ['server', 'bill'] }) } },
];
