/** SCRATCH ONLY (safety builder tests): copy into a scratch app's pb/pb_hooks. Never shipped. */
module.exports = [
  { name: 'test.safety-cron', method: 'POST', fn: 'lib_testsafety.cron', perm: 'signed', agent: 'deny', effect: 'write', desc: 'Test: run a safety cron job at a given instant.', params: { what: { type: 'string', desc: 'missed or certs' }, at: { type: 'string', desc: 'ISO instant' } } },
  { name: 'test.safety-set', method: 'POST', fn: 'lib_testsafety.set', perm: 'signed', agent: 'deny', effect: 'write', desc: 'Test: set fields of a record directly.', params: { collection: { type: 'string', desc: 'Collection' }, id: { type: 'string', desc: 'Record id' }, fields: { type: 'string', desc: 'JSON object' } } },
  { name: 'test.safety-deferred', method: 'POST', fn: 'lib_testsafety.sendDeferred', perm: 'signed', agent: 'deny', effect: 'write', desc: 'Test: run the minute job that sends deferred asks.', params: {} },
  { name: 'test.safety-useby', method: 'GET', fn: 'lib_testsafety.useBy', perm: 'signed', effect: 'read', desc: 'Test: the use-by of a made instant in a zone.', params: { zone: { type: 'string', desc: 'Zone' }, made: { type: 'string', desc: 'ISO' }, hours: { type: 'number', desc: 'Hours' }, basis: { type: 'string', desc: 'hours or days' } } },
  { name: 'test.safety-today', method: 'GET', fn: 'lib_testsafety.todayAt', perm: 'signed', effect: 'read', desc: 'Test: safety.today states at an instant.', params: { outlet: { type: 'string', desc: 'Outlet' }, at: { type: 'string', desc: 'ISO' } } },
  { name: 'test.safety-matrix', method: 'GET', fn: 'lib_testsafety.matrix', perm: 'signed', effect: 'read', desc: 'Test: the allergenMatrix contract.', params: { outlet: { type: 'string', desc: 'Outlet id' } } },
];
