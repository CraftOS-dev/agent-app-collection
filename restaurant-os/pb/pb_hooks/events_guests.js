/**
 * Guests and reach subscriptions (BUILD_SPEC 3.4, phase2-contract 1):
 *
 *   check.closed   { check, sale }    the feedback row of the sale; with a guest on the
 *                                     check the visit, totals, auto tags and points
 *   sale.refunded  { sale, refund }   the visit's spend goes down by the refund
 *   check.voided   { check, whole }   a voided check loses its visit and gives back redeemed points
 *   booking.created { booking, consent } the booking page's marketing tick goes into the consent ledger
 *
 * Emitted here: guest.visited { guest, visit }, feedback.received { feedback },
 * review.imported { review }.
 */
module.exports = {
  on: {
    'check.closed': 'lib_guests.onCheckClosedEvent',
    'sale.refunded': 'lib_guests.onSaleRefunded',
    'check.voided': 'lib_guests.onCheckVoided',
    'booking.created': 'lib_guests_consent.onBookingCreated',
  },
  setup: [],
};
