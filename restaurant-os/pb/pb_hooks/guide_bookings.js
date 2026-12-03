/**
 * app.guide section: bookings and the waitlist. Plain data.
 */
module.exports = {
  title: 'Bookings and the waitlist',
  rules: [
    'bookings.day --day YYYY-MM-DD is one read of a day: shifts with pacing per slot (booked covers against the cap), tables, bookings, blocks, the waitlist and prompts. bookings.list --q answers "when is Kim booked".',
    'To book for a caller or a chat guest (app.guide --topic phone_booking): bookings.availability --day --party --time 20:00 lists that time and the hour around it with the tables by label; then bookings.create --day --time --party --name --phone (or --email), with --allergies \'{"codes":["peanuts"],"note":"..."}\' when said. It lands as booked with source agent, on the best free table; the guest gets a confirmation by plain code. You keep pacing and the shift\'s online maximum; a person may go over them.',
    'Moving a booking (bookings.update with day, time, party or tables) is a proposal a person decides. Details and notes: bookings.note (yours directly). A guest who confirms: bookings.confirm.',
    'People only: seating (bookings.seat opens the check), walk-ins, cancelling, no-shows, deposits, the waitlist\'s texts and seating, shifts, blocks and settings. Hand a request over with inbox.route.',
    'Statuses: booked, confirmed, late (plain code at the outlet\'s grace), seated, finished (its check closed), cancelled, no_show. Turn time runs from Seated to Finished; stays over 4 hours stay out of bookings.stats.',
    'Tables: availability online (or none set), in_house (phone and agent bookings only) or walk_in (never booked); combinable tables next to each other join for a larger party.',
    'The waitlist (waitlist.list, waitlist.quote) is today only. You may add a caller with waitlist.add; quotes are suggested from the tables and turn times.',
    'Slow shifts: plain code writes a slow-shift record once for a shift 24 to 48 hours ahead booked under the outlet\'s threshold.',
  ],
  events: ['Emits booking.created { booking, consent }, booking.seated { booking, check }, booking.finished { booking }, booking.cancelled and booking.no_show. Listens to check.closed (finish), check.opened (offer to seat a booking on that table), check.merged, check.moved and check.voided.'],
  recipes: {
    phone_booking: [
      "A caller (or a chat guest) wants a table: book it in two calls.",
      "1) bookings.availability --day 2026-11-20 --party 4 --time 20:00 answers that time and the slots around it: [{ time, ok, reason, covers_left, tables: [{ id, label, seats }] }] (without --time: every slot of the day). An ok false slot says why (pacing full, no table, closed).",
      "2) bookings.create --day 2026-11-20 --time 20:00 --party 4 --name \"Lim\" --phone \"+60 12 345 6789\" (or --email), with --allergies '{\"codes\":[\"peanuts\"],\"note\":\"one guest, severe\"}' (codes of allergens.list), --occasion birthday|anniversary|date|business|celebration and --note \"...\" when the caller says so. The best free table is given (or --tables '[\"<table id>\"]'). The answer: { booking: { id, day, time, party, table_labels, status, confirmation }, notes }; the guest gets the confirmation by plain code.",
      "3) Tell the caller the day, time, table and that a confirmation is on its way. No slot fits: offer the nearest ok times from step 1, or waitlist.add --name --party --phone for today.",
      "Your bookings are marked as made by you (the source shows agent; a phone call goes in --note). Moving one later is bookings.update (a proposal).",
    ],
  },
};
