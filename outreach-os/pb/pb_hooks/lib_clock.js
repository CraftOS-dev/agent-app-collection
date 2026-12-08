/**
 * The one source of "now" (milliseconds, UTC) for every rule that depends
 * on the time: send windows, the daily limit, the gap, follow-up waits,
 * no-reply, 24-hour agent asks. Pure.
 */
function now() {
  return Date.now();
}

module.exports = { now: now };
