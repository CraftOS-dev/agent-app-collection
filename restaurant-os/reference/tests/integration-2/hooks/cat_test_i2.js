/** SCRATCH ONLY (integration-2 tests): read the bookings engine at a simulated moment, the message words, the guests' messages. Never shipped. */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
module.exports = [
  { name: 'test.i2-now', method: 'GET', fn: 'lib_test_i2.now', perm: 'signed', agent: 'deny', effect: 'read', desc: 'Test: the bookings service day at a moment.', params: { at: S('ISO moment', { required: true }) } },
  { name: 'test.i2-avail', method: 'GET', fn: 'lib_test_i2.avail', perm: 'signed', agent: 'deny', effect: 'read', desc: 'Test: availability at a moment.', params: { day: S('day', { required: true }), party: N('party'), mode: S('mode'), at: S('ISO moment', { required: true }) } },
  { name: 'test.i2-cron', method: 'POST', fn: 'lib_test_i2.cron', perm: 'signed', agent: 'deny', effect: 'write', desc: 'Test: run a bookings cron job at a moment.', params: { job: S('minute or hourly', { required: true }), at: S('ISO moment', { required: true }) } },
  { name: 'test.i2-messages', method: 'GET', fn: 'lib_test_i2.messages', perm: 'signed', agent: 'deny', effect: 'read', desc: 'Test: messages sent for a record.', params: { ref: S('ref id') } },
  { name: 'test.i2-words', method: 'GET', fn: 'lib_test_i2.words', perm: 'signed', agent: 'deny', effect: 'read', desc: 'Test: money, day and time in guest words.', params: { minor: N('minor'), currency: S('currency'), locale: S('locale'), day: S('day'), time: S('time') } },
  { name: 'test.i2-booking', method: 'GET', fn: 'lib_test_i2.booking', perm: 'signed', agent: 'deny', effect: 'read', desc: 'Test: a booking record with its instants.', params: { booking: S('booking', { required: true }) } },
  { name: 'test.i2-checked', method: 'GET', fn: 'lib_test_i2.checked', perm: 'signed', agent: 'deny', effect: 'read', desc: 'Test: the slow-shift ledger of the first outlet.', params: {} },
  { name: 'test.i2-exception', method: 'POST', fn: 'lib_test_i2.exception', perm: 'signed', agent: 'deny', effect: 'write', desc: 'Test: an exception row as the team writes them.', params: { kind: S('kind', { required: true }), label: S('label') } },
  { name: 'test.i2-notes', method: 'GET', fn: 'lib_test_i2.notes', perm: 'signed', agent: 'deny', effect: 'read', desc: 'Test: notifications by kind.', params: { kind: S('kind') } },
];
