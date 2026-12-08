/** SCRATCH ONLY (channels builder tests). Never shipped. */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
module.exports = [
  { name: 'test.tables', method: 'POST', fn: 'lib_chtest.tables', perm: 'admin:edit', agent: 'deny', effect: 'write', desc: 'Test: an area with tables T1 to T8.', params: { outlet: S('Outlet', { required: true }) } },
  { name: 'test.minute', method: 'POST', fn: 'lib_chtest.minute', perm: 'signed', agent: 'deny', effect: 'write', desc: 'Test: run the channels minute job now.', params: {} },
  { name: 'test.age-ask', method: 'POST', fn: 'lib_chtest.ageAsk', perm: 'signed', agent: 'deny', effect: 'write', desc: 'Test: age an ask by hours.', params: { job: S('Job', { required: true }), record: S('Record', { required: true }), hours: N('Hours', { required: true }) } },
  { name: 'test.pushes', method: 'GET', fn: 'lib_chtest.pushes', perm: 'signed', agent: 'deny', effect: 'read', desc: 'Test: pushes of a channel.', params: { channel: S('Channel', { required: true }) } },
  { name: 'test.raw', method: 'GET', fn: 'lib_chtest.raw', perm: 'signed', agent: 'deny', effect: 'read', desc: 'Test: a raw record.', params: { collection: S('c', { required: true }), id: S('id', { required: true }) } },
  { name: 'test.unpause-now', method: 'POST', fn: 'lib_chtest.unpauseNow', perm: 'signed', agent: 'deny', effect: 'write', desc: 'Test: make a pause end now.', params: { channel: S('Channel', { required: true }) } },
  { name: 'test.audit-scan', method: 'GET', fn: 'lib_chtest.auditScan', perm: 'signed', agent: 'deny', effect: 'read', desc: 'Test: does any audit row or record hold a text.', params: { text: S('Text', { required: true }) } },
];
