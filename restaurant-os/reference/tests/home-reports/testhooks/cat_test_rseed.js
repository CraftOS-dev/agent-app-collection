/** SCRATCH ONLY (home-reports tests): fast seeding of the register's shapes. Never shipped. */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
module.exports = [
  { name: 'test.rseed', method: 'POST', fn: 'lib_test_rseed.bulk', perm: 'admin:edit', agent: 'deny', effect: 'write', desc: 'Test: realistic sales, tickets, exceptions, refunds, shifts and days for trading days ago.', params: { outlet: S('Outlet', { required: true }), from_ago: N('First day, days ago', { required: true }), to_ago: N('Last day, days ago', { required: true }), per_day: N('Sales a day', { required: true }), seed: N('Seed') } },
  { name: 'test.rrows', method: 'POST', fn: 'lib_test_rseed.rows', perm: 'admin:edit', agent: 'deny', effect: 'write', desc: 'Test: explicit fixture rows (sales, refunds, exceptions, tickets, shifts, checks).', params: { outlet: S('Outlet', { required: true }), data: S('JSON rows', { required: true }) } },
];
module.exports.push({ name: 'test.sql', method: 'POST', fn: 'lib_test_rseed.sql', perm: 'admin:edit', agent: 'deny', effect: 'write', desc: 'Test: time a read query.', params: { sql: S('SQL', { required: true }), n: N('Repeats') } });
