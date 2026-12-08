/**
 * SCRATCH ONLY (kernel-backend tests): ops that stand in for module ops, so the
 * kernel's approval, proposal and ask machinery can be tested. Never shipped.
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
module.exports = [
  { name: 'test.void', method: 'POST', fn: 'lib_test.voidLine', perm: 'register:edit', device: true, agent: 'deny', approve: 'void_fired', effect: 'write', desc: 'Test: void a fired line.', params: { outlet: S('Outlet') } },
  { name: 'test.discount', method: 'POST', fn: 'lib_test.discount', perm: 'register:edit', device: true, agent: 'deny', approve: 'discount_over', approve_in: 'handler', effect: 'write', desc: 'Test: a discount of pct percent.', params: { pct: N('Percent', { required: true }) } },
  { name: 'test.set-phone', method: 'POST', fn: 'lib_test.setPhone', perm: 'admin:edit', agent: 'propose', kind: 'menu', effect: 'write', diff: { collection: 'outlets', id: 'outlet', fields: { phone: 'phone' } }, desc: 'Test: set the phone of an outlet.', params: { outlet: S('Outlet id', { required: true }), phone: S('Phone', { required: true }) } },
  { name: 'test.age-ask', method: 'POST', fn: 'lib_test.ageAsk', perm: 'signed', agent: 'deny', effect: 'write', desc: 'Test: age an ask by hours.', params: { job: S('Job', { required: true }), record: S('Record', { required: true }), hours: N('Hours', { required: true }) } },
  { name: 'test.idle', method: 'POST', fn: 'lib_test.idle', perm: 'signed', agent: 'deny', effect: 'write', desc: 'Test: make the open sessions of a device idle and run the minute job.', params: { device: S('Device', { required: true }), minutes: N('Minutes', { required: true }) } },
  { name: 'test.note', method: 'POST', fn: 'lib_test.note', perm: 'admin:edit', agent: 'allow', undo: 'lib_test.unnote', effect: 'write', desc: 'Test: the agent writes a draft note on an outlet (receipt footer).', params: { outlet: S('Outlet', { required: true }), text: S('Text', { required: true }) } },
];
