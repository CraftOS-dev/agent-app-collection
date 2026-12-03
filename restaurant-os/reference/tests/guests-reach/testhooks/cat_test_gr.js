/**
 * SCRATCH ONLY (guests-reach tests): run the reach cron jobs now, note a
 * slow shift as the bookings cron would, make stub bookings, move records
 * back in time, and read the mock providers. Never shipped.
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
module.exports = [
  { name: 'test.cron', method: 'POST', fn: 'lib_test_gr.cron', perm: 'signed', agent: 'deny', effect: 'write', desc: 'Test: run a reach cron job now.', params: { job: S('reach_send, reach_journeys, reach_replies, guests_nightly', { required: true }) } },
  { name: 'test.slow-shift', method: 'POST', fn: 'lib_test_gr.slowShift', perm: 'signed', agent: 'deny', effect: 'write', desc: 'Test: note a slow shift as the bookings cron does.', params: { outlet: S('Outlet', { required: true }), day: S('Day', { required: true }), period: S('Period'), booked: N('Booked covers'), capacity: N('Capacity') } },
  { name: 'test.booking', method: 'POST', fn: 'lib_test_gr.booking', perm: 'signed', agent: 'deny', effect: 'write', desc: 'Test: a stub booking row.', params: { outlet: S('Outlet', { required: true }), guest: S('Guest', { required: true }), day: S('Day', { required: true }), status: S('Status', { required: true }) } },
  { name: 'test.age', method: 'POST', fn: 'lib_test_gr.age', perm: 'signed', agent: 'deny', effect: 'write', desc: 'Test: move a record back in time (created, or a date field) by minutes.', params: { collection: S('Collection', { required: true }), record: S('Record', { required: true }), field: S('Field (default created)'), minutes: N('Minutes back', { required: true }) } },
  { name: 'test.set', method: 'POST', fn: 'lib_test_gr.set', perm: 'signed', agent: 'deny', effect: 'write', desc: 'Test: set fields on a record (JSON).', params: { collection: S('Collection', { required: true }), record: S('Record', { required: true }), fields: S('JSON', { required: true }) } },
  { name: 'test.mock', method: 'GET', fn: 'lib_test_gr.mock', perm: 'signed', agent: 'deny', effect: 'read', desc: 'Test: the requests the mock providers got.', params: {} },
  { name: 'test.mock-reset', method: 'POST', fn: 'lib_test_gr.mockReset', perm: 'signed', agent: 'deny', effect: 'write', desc: 'Test: clear the mock and set its inbound replies.', params: { inbound: S('JSON list of inbound SMS') } },
  { name: 'test.age-ask', method: 'POST', fn: 'lib_test_gr.ageAsk', perm: 'signed', agent: 'deny', effect: 'write', desc: 'Test: age an ask by hours.', params: { job: S('Job', { required: true }), record: S('Record', { required: true }), hours: N('Hours', { required: true }) } },
  { name: 'test.send', method: 'POST', fn: 'lib_test_gr.send', perm: 'signed', agent: 'deny', effect: 'write', desc: 'Test: lib_messaging.send as another module calls it.', params: { outlet: S('Outlet'), guest: S('Guest'), channel: S('Channel', { required: true }), to: S('To'), purpose: S('Purpose', { required: true }), template: S('Template'), text: S('Text'), queue: S('Queue only') } },
  { name: 'test.get', method: 'GET', fn: 'lib_test_gr.get', perm: 'signed', agent: 'deny', effect: 'read', desc: 'Test: one record by a field.', params: { collection: S('Collection', { required: true }), field: S('Field', { required: true }), value: S('Value', { required: true }) } },
  { name: 'test.recompute', method: 'POST', fn: 'lib_test_gr.recompute', perm: 'signed', agent: 'deny', effect: 'write', desc: 'Test: recompute every guest from the visits.', params: {} },
  { name: 'test.words', method: 'GET', fn: 'lib_test_gr.words', perm: 'signed', agent: 'deny', effect: 'read', desc: 'Test: a day and a time in each locale given.', params: { day: S('Day', { required: true }), time: S('Time', { required: true }), locales: S('Comma list', { required: true }) } },
  { name: 'test.emit', method: 'POST', fn: 'lib_test_gr.emit', perm: 'signed', agent: 'deny', effect: 'write', desc: 'Test: emit an event as another module does.', params: { event: S('Event', { required: true }), payload: S('JSON', { required: true }) } },
];
