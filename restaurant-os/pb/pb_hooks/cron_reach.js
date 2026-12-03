/**
 * Reach housekeeping (plain code, never a trigger; BUILD_SPEC 3.6):
 *   every minute     due campaigns write their messages; queued messages go out
 *   every 5 minutes  journeys send to whoever is due; SMS replies are read for opt-out words
 *   nightly          guests' auto tags (lapsed, birthdays) and no-shows
 */
module.exports = [
  { name: 'reach_send', schedule: '* * * * *', fn: 'lib_reach.minute' },
  { name: 'reach_journeys', schedule: '*/5 * * * *', fn: 'lib_journeys.runDue' },
  { name: 'reach_replies', schedule: '2-59/5 * * * *', fn: 'lib_messaging.syncInbound' },
  { name: 'guests_nightly', schedule: '47 19 * * *', fn: 'lib_guests.daily' },
];
