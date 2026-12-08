/** SCRATCH ONLY (integration-3 tests). Never shipped. */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
module.exports = [
  { name: 'zzi3.events', method: 'GET', fn: 'lib_zzi3.events', perm: 'admin:view', agent: 'deny', effect: 'read', desc: 'Test: the events seen.' },
  { name: 'zzi3.reset', method: 'POST', fn: 'lib_zzi3.reset', perm: 'admin:view', agent: 'deny', effect: 'write', desc: 'Test: forget the events seen.' },
  { name: 'zzi3.tables', method: 'POST', fn: 'lib_zzi3.tables', perm: 'admin:edit', agent: 'deny', effect: 'write', desc: 'Test: an area with tables T1 to T6.', params: { outlet: S('Outlet', { required: true }) } },
  { name: 'zzi3.minute', method: 'POST', fn: 'lib_zzi3.minute', perm: 'signed', agent: 'deny', effect: 'write', desc: 'Test: run the channels minute job now.' },
  { name: 'zzi3.pushes', method: 'GET', fn: 'lib_zzi3.pushes', perm: 'signed', agent: 'deny', effect: 'read', desc: 'Test: pushes of a channel.', params: { channel: S('Channel', { required: true }) } },
  { name: 'zzi3.moves', method: 'GET', fn: 'lib_zzi3.moves', perm: 'signed', agent: 'deny', effect: 'read', desc: 'Test: stock moves of a record.', params: { ref: S('Ref id', { required: true }) } },
  { name: 'zzi3.hook-count', method: 'GET', fn: 'lib_zzi3.hookCount', perm: 'signed', agent: 'deny', effect: 'read', desc: 'Test: is the old kitchen_orders hook there.' },
];
