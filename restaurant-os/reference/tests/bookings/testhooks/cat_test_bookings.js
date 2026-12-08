/** SCRATCH ONLY (bookings tests): run the bookings cron jobs at a simulated moment, read messages and slow shifts. Never shipped. */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
const B = (desc) => ({ type: 'boolean', desc: desc });
module.exports = [
  { name: 'test.bk-cron', method: 'POST', fn: 'lib_test_bookings.cron', perm: 'signed', agent: 'deny', effect: 'write', desc: 'Test: run a bookings cron job at a moment.', params: { job: S('minute or hourly', { required: true }), at: S('ISO moment', { required: true }) } },
  { name: 'test.bk-messages', method: 'GET', fn: 'lib_test_bookings.messages', perm: 'signed', agent: 'deny', effect: 'read', desc: 'Test: messages sent.', params: { ref: S('ref id') } },
  { name: 'test.bk-slow', method: 'GET', fn: 'lib_test_bookings.slow', perm: 'signed', agent: 'deny', effect: 'read', desc: 'Test: slow shifts.', params: {} },
  { name: 'test.bk-block-channel', method: 'POST', fn: 'lib_test_bookings.block', perm: 'signed', agent: 'deny', effect: 'write', desc: 'Test: block a channel as no provider.', params: { channel: S('channel', { required: true }), on: B('on') } },
  { name: 'test.bk-age-check', method: 'POST', fn: 'lib_test_bookings.ageCheck', perm: 'signed', agent: 'deny', effect: 'write', desc: 'Test: move a booking seated_at back by minutes.', params: { booking: S('booking', { required: true }), minutes: N('minutes', { required: true }) } },
  { name: 'test.bk-notifications', method: 'GET', fn: 'lib_test_bookings.notes', perm: 'signed', agent: 'deny', effect: 'read', desc: 'Test: notifications by kind.', params: {} },
  { name: 'test.bk-check', method: 'GET', fn: 'lib_test_bookings.check', perm: 'signed', agent: 'deny', effect: 'read', desc: 'Test: a check record.', params: { check: S('check', { required: true }) } },
  { name: 'test.bk-age-created', method: 'POST', fn: 'lib_test_bookings.ageCreated', perm: 'signed', agent: 'deny', effect: 'write', desc: 'Test: move a booking created back by minutes.', params: { booking: S('booking', { required: true }), minutes: N('minutes', { required: true }) } },
];
