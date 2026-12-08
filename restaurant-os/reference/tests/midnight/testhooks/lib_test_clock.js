/// <reference path="../pb_data/types.d.ts" />
/**
 * SCRATCH ONLY (midnight tests). Never shipped. test.clock-set moves the
 * scratch server's clock (zzclock.js) to an instant, or back to the real one.
 */
function set(ctx, p) {
  require(`${__hooks}/zzclock.js`);
  const Real = globalThis.__zcReal || Date;
  const at = p.at === undefined || p.at === null ? '' : String(p.at);
  let off = 0;
  if (at !== '') {
    const ms = Real.parse(at);
    if (Number.isNaN(ms)) throw new Error('at is an ISO instant, e.g. 2026-11-26T00:30:00+08:00');
    off = ms - Real.now();
  }
  ctx.app.store().set('zz_clock_off_ms', off);
  ctx.audited = true;
  // Installed = both libraries every VM loads first require the clock (install.mjs).
  const has = (lib) => toString($os.readFile(`${__hooks}/${lib}`)).indexOf('zzclock.js') >= 0;
  return { real: new Real(Real.now()).toISOString(), now: new Date().toISOString(), off_ms: off, installed: has('lib_util.js') && has('lib_ops.js') };
}

module.exports = { set: set };
