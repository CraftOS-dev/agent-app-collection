/// <reference path="../pb_data/types.d.ts" />
/**
 * Adapter: the restaurant's own ordering pages (online ordering by the
 * outlet's public address, QR at the table). Orders arrive through the
 * public operations (order.place, table.add), never through the hook route;
 * the pages read the menu, the 86 board and the channel state live, so there
 * is nothing to push.
 */
module.exports = {
  label: 'Your own ordering',
  kinds: ['online', 'qr'],
  hook: false,
  api: false,
  secret: 'none',
  fields: [],
};
