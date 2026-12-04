/**
 * The minute jobs (five fields, read in the user's zone; fn(app)), run by
 * hooks.pb.js through lib_cron.runDue.
 */
module.exports = [
  { name: 'send_due', schedule: '* * * * *', fn: 'lib_send.sendDue' },
  { name: 'sweep', schedule: '* * * * *', fn: 'lib_watch.cronSweep' },
  { name: 'agent', schedule: '* * * * *', fn: 'lib_agent.cronTick' },
];
