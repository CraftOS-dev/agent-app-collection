/**
 * Bookings housekeeping (plain code, never a trigger): every minute the
 * confirmations, reminders, late marks, no-show prompts and waitlist texts;
 * every hour the slow-shift check of shifts coming within 48 hours.
 */
module.exports = [
  { name: 'bookings_minute', schedule: '* * * * *', fn: 'lib_bookings_cron.minute' },
  { name: 'bookings_slow_shifts', schedule: '17 * * * *', fn: 'lib_bookings_cron.hourly' },
];
