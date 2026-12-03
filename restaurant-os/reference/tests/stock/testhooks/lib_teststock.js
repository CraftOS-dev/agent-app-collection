/// <reference path="../pb_data/types.d.ts" />
/** SCRATCH ONLY (stock builder tests). Never shipped. */
function sendDeferred(ctx) {
  ctx.audited = true;
  return { sent: require(`${__hooks}/lib_agent.js`).sendDeferred(ctx.app) };
}
module.exports = { sendDeferred };
