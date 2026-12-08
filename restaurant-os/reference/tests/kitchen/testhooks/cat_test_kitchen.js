/** SCRATCH ONLY (kitchen builder tests): tables until the floor ships, and aging tickets. Never shipped. */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
module.exports = [
  { name: 'test.kitchen-tables', method: 'POST', fn: 'lib_test_kitchen.tables', perm: 'admin:edit', agent: 'deny', effect: 'write', desc: 'Test: an area with tables T1 to T20 for an outlet.', params: { outlet: S('Outlet', { required: true }) } },
  { name: 'test.kitchen-age', method: 'POST', fn: 'lib_test_kitchen.age', perm: 'admin:edit', agent: 'deny', effect: 'write', desc: 'Test: move a check kitchen tickets and order back in time by minutes.', params: { check: S('Check', { required: true }), minutes: N('Minutes', { required: true }) } },
  { name: 'test.kitchen-age-ready', method: 'POST', fn: 'lib_test_kitchen.ageReady', perm: 'admin:edit', agent: 'deny', effect: 'write', desc: 'Test: move an order ready time back by minutes.', params: { check: S('Check', { required: true }), minutes: N('Minutes', { required: true }) } },
];
