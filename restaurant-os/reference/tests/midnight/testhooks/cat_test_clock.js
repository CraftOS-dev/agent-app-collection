/** SCRATCH ONLY (midnight tests): the simulated clock. Never shipped. */
module.exports = [
  { name: 'test.clock-set', method: 'POST', fn: 'lib_test_clock.set', perm: 'public', agent: 'deny', effect: 'write', desc: 'Test: run the scratch server clock at an instant (empty: the real clock).', params: { at: { type: 'string', desc: 'ISO instant, e.g. 2026-11-26T00:30:00+08:00' } } },
];
