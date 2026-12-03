/**
 * Channel subscriptions (lib_events.js reads this file). Plain code.
 *
 *   item.86, item.back   86 once, everywhere: every connected channel of the
 *                        outlet is told (queued, sent by the minute job)
 *   check.fired          a channel order on that check is preparing
 *   check.closed         an own order paid at the register is picked up or
 *                        delivered; a QR table is done
 *   check.voided         a whole void at the register cancels its channel order
 *   order.ready          the kitchen's whole order is ready (the last station
 *                        bumped, or the expo's Ready): its channel orders are
 *                        ready, the platform is told (queued) and an online
 *                        guest gets the ready text (queued)
 */
module.exports = {
  on: {
    'item.86': 'lib_channels_sync.onItem86',
    'item.back': 'lib_channels_sync.onItemBack',
    'check.fired': 'lib_channels_orders.onFired',
    'check.closed': 'lib_channels_orders.onClosed',
    'check.voided': 'lib_channels_orders.onVoided',
    'order.ready': 'lib_channels_orders.onOrderReady',
  },
  setup: [],
};
