/**
 * Stock subscriptions (lib_events.js reads this file).
 *
 *   check.closed    depletion inside the close: live recipes x sold quantity,
 *                   one move per sale line and stock item (never doubled)
 *   check.reopened  the reversed sale's depletion is reversed too
 *   sale.refunded   the refunded share goes back to stock when the refund's
 *                   reason is one the owner listed (stock settings)
 *
 * Emitted by stock: stock.low { item, outlet, qty, reorder_at } when an item
 * first goes at or under its reorder point at an outlet, and po.received
 * { po, receipt, outlet } when a delivery is received.
 *
 * No setup step: stock is optional for a first service.
 */
module.exports = {
  on: {
    'check.closed': 'lib_stock.onCheckClosed',
    'check.reopened': 'lib_stock.onReopened',
    'sale.refunded': 'lib_stock.onRefunded',
  },
  setup: [],
};
