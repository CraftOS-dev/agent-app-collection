/** SCRATCH ONLY (register builder tests): tables until the floor builder lands, and aging an ask. Never shipped. */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
module.exports = [
  { name: 'test.tables', method: 'POST', fn: 'lib_testseed.tables', perm: 'admin:edit', agent: 'deny', effect: 'write', desc: 'Test: an area with tables T1 to T8 for an outlet.', params: { outlet: S('Outlet', { required: true }) } },
  { name: 'test.age-ask', method: 'POST', fn: 'lib_testseed.ageAsk', perm: 'signed', agent: 'deny', effect: 'write', desc: 'Test: age an ask by hours.', params: { job: S('Job', { required: true }), record: S('Record', { required: true }), hours: N('Hours', { required: true }) } },
];
