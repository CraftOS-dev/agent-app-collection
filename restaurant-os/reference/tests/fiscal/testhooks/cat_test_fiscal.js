/** SCRATCH ONLY (fiscal builder tests): age an e-invoice's validation, move a sale to another day, read raw rows. Never shipped. */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
module.exports = [
  { name: 'test.einvoice-age', method: 'POST', fn: 'lib_testfiscal.age', perm: 'admin:edit', agent: 'deny', effect: 'write', desc: 'Test: move an e-invoice validation back by hours.', params: { einvoice: S('Id', { required: true }), hours: N('Hours', { required: true }) } },
  { name: 'test.sale-day', method: 'POST', fn: 'lib_testfiscal.saleDay', perm: 'admin:edit', agent: 'deny', effect: 'write', desc: 'Test: set a sale trading day.', params: { sale: S('Id', { required: true }), day: S('YYYY-MM-DD', { required: true }) } },
  { name: 'test.fiscal-raw', method: 'GET', fn: 'lib_testfiscal.raw', perm: 'admin:edit', agent: 'deny', effect: 'read', desc: 'Test: raw fiscal rows.', params: { outlet: S('Outlet', { required: true }) } },
  { name: 'test.fiscal-cron', method: 'POST', fn: 'lib_testfiscal.cron', perm: 'admin:edit', agent: 'deny', effect: 'write', desc: 'Test: run the fiscal minute or daily job now.', params: { which: S('minute or daily', { required: true }), outlet: S('Outlet') } },
];
