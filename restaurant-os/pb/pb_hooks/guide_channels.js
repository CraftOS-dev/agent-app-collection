/**
 * app.guide section: channels (own online ordering, QR at the table,
 * delivery platforms through adapters, the strip, 86 everywhere, payouts).
 */
module.exports = {
  title: 'Channels',
  rules: [
    'channels.list --outlet {id}: every channel with open, paused or closed (and why: hours, paused, busy at its order limit), the quote in minutes, today\'s orders and the sync state with the platform. channels.get --channel {id} adds the log of updates sent.',
    'Providers: own (the online ordering page #/p/order/<slug> and QR at the table #/p/t/<token>), deliverect, otter, urbanpiper, grabfood (orders arrive at /api/channels/hook/<channel>), webhook (a documented JSON format for any website or aggregator), manual (orders keyed in from a platform tablet with channel-orders.add).',
    'Every channel order is one check (source channel or online, mode delivery, takeaway, online or qr) priced at the channel\'s price level. Lines the menu cannot sell stay on the order as problems and the order waits for a person.',
    'Orders: channel-orders.list (live) and channel-orders.get. Accept, reject, ready and handed over are for people and devices; the platform is told by plain code. channel-orders.add keys in an order; yours lands as a draft a person sends.',
    'The strip: channels.pause (20, 40 minutes, the rest of the day, until a time), channels.resume, channels.close and channels.delay (minutes added to quotes) are for people and devices. Plain code opens a pause again at its time.',
    '86 once, everywhere: an 86 or a return on the menu reaches every connected channel by itself (queued, sent within a minute, retried); a tablet channel gets a to-do for a person. Credentials and secrets are never shown to you.',
    'Menus: channels.menu --channel {id} is the menu as the channel sells it. channels.publish sends it by API where there is one (deliverect, grabfood, webhook with a callback); for others it asks you (channel_publish) to publish with your tools, then channels.publish-done. Your publish request is a proposal.',
    'Payouts: payouts.import takes a statement CSV with a column mapping; lines match orders by id. payouts.get shows each line with the commission expected from the channel rate. Reconcile (payout_reconcile): payouts.match, payouts.dispute, payouts.adjust (a proposal), payouts.finish.',
    'Online ordering page: online.settings and online.save (pickup, delivery zones by postcode or radius with fees and minimums, slots, payment at pickup or on delivery). Every fee and the service charge are shown to guests before they order. QR codes: qr.list, qr.make; rotating or switching a code off is for people.',
  ],
  events: [],
};
