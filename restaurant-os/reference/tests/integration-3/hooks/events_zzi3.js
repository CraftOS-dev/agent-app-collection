/** SCRATCH ONLY (integration-3 tests): record the kitchen's ready events and refunds. Never shipped. */
module.exports = {
  on: {
    'kitchen.ready': 'lib_zzi3.onKitchenReady',
    'order.ready': 'lib_zzi3.onOrderReady',
    'sale.refunded': 'lib_zzi3.onRefunded',
  },
  setup: [],
};
