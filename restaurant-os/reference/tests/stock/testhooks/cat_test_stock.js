/** SCRATCH ONLY (stock builder tests): copy into a scratch app's pb/pb_hooks. Never shipped. */
module.exports = [{ name: 'test.send-deferred', method: 'POST', fn: 'lib_teststock.sendDeferred', perm: 'signed', agent: 'deny', effect: 'write', desc: 'Test: run the minute job that sends asks a cooldown held back.', params: {} }];
