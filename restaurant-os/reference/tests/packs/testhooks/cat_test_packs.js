/**
 * SCRATCH ONLY (packs tests): price a check on any day with the outlet's
 * rates through lib_calc.price, as the register does. Never shipped.
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
module.exports = [
  { name: 'test.price', method: 'GET', fn: 'lib_testpacks.price', perm: 'admin:view', agent: 'deny', effect: 'read', desc: 'Test: lib_calc.price on a day.', params: { outlet: S('Outlet', { required: true }), day: S('Day', { required: true }), mode: S('Check mode'), covers: S('Covers'), lines: S('JSON [{class, unit_minor, qty}]', { required: true }) } },
];
