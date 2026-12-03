/// <reference path="../pb_data/types.d.ts" />
/**
 * Adapter: a platform reached only through its own tablet. Staff key its
 * orders in (channel-orders.add); what the platform must hear (an 86, a
 * pause) becomes a to-do for a person on the channel ("mark Laksa sold out
 * on the tablet"), done by hand and ticked off (channels.push-done). Nothing
 * is sent from here.
 */
function byHand() {
  return { ok: false, skip: true, error: 'Done by hand on the tablet' };
}

module.exports = {
  label: 'Platform tablet',
  kinds: ['delivery'],
  hook: false,
  api: false,
  secret: 'none',
  fields: [],
  push86: byHand,
  pushPause: byHand,
};
