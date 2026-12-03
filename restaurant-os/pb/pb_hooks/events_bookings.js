/**
 * Bookings subscriptions (BUILD_SPEC 3.4, phase2-contract 2):
 *   check.closed   the party paid: its seated booking is finished (turn time Seated to Finished)
 *   check.opened   a check opened on a table a booking is about to use: the host is offered to seat that booking there
 *   check.merged   bookings of the checks merged in follow the check they joined
 *   check.moved    a seated booking follows its check to the new table
 *   check.voided   the whole check voided: the party left, its booking is finished without a turn time
 * Bookings emits: booking.created { booking, consent } (consent.marketing when the guest ticked offers on the
 * booking page: { granted, channels, at, source, proof }), booking.seated { booking, check }, booking.finished { booking },
 * booking.cancelled { booking }, booking.no_show { booking }. No setup step.
 */
module.exports = {
  on: {
    'check.closed': 'lib_bookings.onCheckClosed',
    'check.opened': 'lib_bookings.onCheckOpened',
    'check.merged': 'lib_bookings.onCheckMerged',
    'check.moved': 'lib_bookings.onCheckMoved',
    'check.voided': 'lib_bookings.onCheckVoided',
  },
  setup: [],
};
