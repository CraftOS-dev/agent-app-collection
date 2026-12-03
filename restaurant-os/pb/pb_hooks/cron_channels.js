/**
 * Channel housekeeping (plain code, never a trigger): every minute, paused
 * channels whose time is up open again, scheduled orders go to the kitchen
 * at their time, and waiting updates to platforms are sent (failed ones
 * again after 1, 2, 4, 8, 16, 32 and 60 minutes); nightly, old sent updates go.
 */
module.exports = [
  { name: 'channels_minute', schedule: '* * * * *', fn: 'lib_channels_sync.minute' },
  { name: 'channels_prune', schedule: '41 3 * * *', fn: 'lib_channels_sync.prune' },
];
