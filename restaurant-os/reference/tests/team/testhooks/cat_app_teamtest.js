/**
 * SCRATCH ONLY (team tests): seed sales history, write punches at a given
 * time, run the team's plain-code scans at a given time, make a member
 * linked to a staff record. Never shipped.
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
module.exports = [
  { name: 'teamtest.sales', method: 'POST', fn: 'lib_teamtest.sales', perm: 'admin:full', agent: 'deny', effect: 'write', desc: 'Test: seed sales rows.', params: { outlet: S('Outlet', { required: true }), rows: S('JSON list', { required: true }) } },
  { name: 'teamtest.punch', method: 'POST', fn: 'lib_teamtest.punch', perm: 'admin:full', agent: 'deny', effect: 'write', desc: 'Test: a punch at a time.', params: { outlet: S('Outlet', { required: true }), staff: S('Staff', { required: true }), kind: S('Kind', { required: true }), at: S('ISO', { required: true }), day: S('Day', { required: true }), shift: S('Shift') } },
  { name: 'teamtest.scan', method: 'POST', fn: 'lib_teamtest.scan', perm: 'admin:full', agent: 'deny', effect: 'write', desc: 'Test: run a scan at a time.', params: { what: S('missed or risk', { required: true }), now: S('ISO', { required: true }) } },
  { name: 'teamtest.member', method: 'POST', fn: 'lib_teamtest.member', perm: 'admin:full', agent: 'deny', effect: 'write', desc: 'Test: a member linked to a staff record.', params: { email: S('Email', { required: true }), name: S('Name', { required: true }), role: S('Role code', { required: true }), staff: S('Staff') } },
];
