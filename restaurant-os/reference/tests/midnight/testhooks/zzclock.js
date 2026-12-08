/// <reference path="../pb_data/types.d.ts" />
/**
 * SCRATCH ONLY (midnight tests). Never shipped, never copied into APP's
 * pb_hooks: install.mjs puts it in a scratch copy and requires it at the top
 * of that copy's lib_util.js and lib_ops.js, so every operation, job and cron
 * of every VM reads the same simulated clock.
 *
 * Date.now() and new Date() run `zz_clock_off_ms` (in $app.store(), shared by
 * every VM; set by test.clock-set) ahead of the real clock; 0 or missing is
 * the real clock. Dates made from a value, Date.parse and Date.UTC are untouched.
 */
const G = globalThis;
if (G.__zcReal === undefined) {
  const Real = Date;
  G.__zcReal = Real;
  const off = () => {
    try {
      const v = $app.store().get('zz_clock_off_ms');
      return typeof v === 'number' ? v : Number(v) || 0;
    } catch (err) {
      return 0;
    }
  };
  const Fake = function () {
    const a = Array.prototype.slice.call(arguments);
    if (!(this instanceof Fake)) return new Real(Real.now() + off()).toString();
    if (a.length === 0) return new Real(Real.now() + off());
    if (a.length === 1) return new Real(a[0]);
    return new (Function.prototype.bind.apply(Real, [null].concat(a)))();
  };
  Fake.prototype = Real.prototype;
  Fake.now = function () {
    return Real.now() + off();
  };
  Fake.UTC = Real.UTC;
  Fake.parse = Real.parse;
  G.Date = Fake;
}
module.exports = {};
