/**
 * SCRATCH ONLY (menu tests): stand-ins for events other modules emit, the
 * minute job and timing. Never shipped.
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
module.exports = [
  { name: 'menutest.emit', method: 'POST', fn: 'lib_zzmenutest.emit', perm: 'admin:full', agent: 'deny', effect: 'write', desc: 'Test: emit an event.', params: { event: S('Event', { required: true }), payload: S('JSON', { required: true }) } },
  { name: 'menutest.cron', method: 'POST', fn: 'lib_zzmenutest.cron', perm: 'admin:full', agent: 'deny', effect: 'write', desc: 'Test: run the menu return job now.' },
  { name: 'menutest.age-ask', method: 'POST', fn: 'lib_zzmenutest.ageAsk', perm: 'signed', agent: 'deny', effect: 'write', desc: 'Test: age an ask by hours.', params: { job: S('Job', { required: true }), record: S('Record', { required: true }), hours: N('Hours', { required: true }) } },
  { name: 'menutest.timing', method: 'GET', fn: 'lib_zzmenutest.timing', perm: 'admin:full', agent: 'deny', effect: 'read', desc: 'Test: time lib_menu.grid in process.', params: { runs: N('Runs') } },
  { name: 'menutest.prof', method: 'GET', fn: 'lib_zzmenutest.prof', perm: 'admin:full', agent: 'deny', effect: 'read', desc: 'Test: profile.' },
];
