/**
 * Fiscal subscriptions (lib_events.js reads this file). Each writes inside
 * the register's transaction; the signing device is called after the commit
 * (fiscal.pb.js), never inside it.
 *
 *   check.opened    a TSE outlet starts the check's receipt transaction
 *   check.fired     a send of a table check is an order transaction
 *   check.voided    a voided sent line is a negative order; a voided check cancels its transaction
 *   check.merged    the checks merged away end their transactions
 *   check.closed    the sale is signed (TSE), marked non-fiscal (a till alongside) or
 *                   tracked for e-invoices (a sale above the limit gets its own draft)
 *   check.reopened  the reversed sale is a negative receipt; e-invoices note it when valid
 *   sale.refunded   a negative receipt (TSE); a refund note on a valid e-invoice
 *   day.closed      the provider's day close: transactions left open are cancelled
 *
 * Fiscal emits nothing; screens read fiscal.status and einvoices.list.
 */
module.exports = {
  on: {
    'check.opened': 'lib_fiscal.onOpened',
    'check.fired': 'lib_fiscal.onFired',
    'check.voided': 'lib_fiscal.onVoided',
    'check.merged': 'lib_fiscal.onMerged',
    'check.closed': 'lib_fiscal.onClosed',
    'check.reopened': 'lib_fiscal.onReopened',
    'sale.refunded': 'lib_fiscal.onRefunded',
    'day.closed': 'lib_fiscal.onDayClosed',
  },
  setup: [],
};
