/**
 * Food safety housekeeping (plain code, never a trigger): every five
 * minutes, live checklists of a trading day that is over and was not signed
 * are marked missed; every hour, certificates coming within the reminder
 * days of their expiry, or expired, are announced once each.
 */
module.exports = [
  { name: 'safety_missed_runs', schedule: '*/5 * * * *', fn: 'lib_safety_cron.markMissed' },
  { name: 'safety_certificate_notices', schedule: '7 * * * *', fn: 'lib_safety_cron.certNotices' },
];
