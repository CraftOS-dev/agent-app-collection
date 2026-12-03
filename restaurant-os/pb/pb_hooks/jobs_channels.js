/**
 * Channel jobs for your AI agent (plain data; lib_agent.js and
 * tools/gen_triggers.mjs read it; BUILD_SPEC 9). One job per kind of work,
 * fired with the record's id by a person's click or, when the owner switched
 * it on, by the event named in `automatic`. Never by a timer. Order intake,
 * statuses, 86 and pauses are plain code and never wait on your AI agent.
 */
module.exports = [
  {
    job: 'channel_publish',
    first: { op: 'channels.get', param: 'channel' },
    param: 'channel_id',
    collection: 'channels',
    record: 'channel',
    label: 'name',
    outlet: 'outlet',
    cooldown: 30,
    title: 'Publish the menu to a channel without an API',
    automatic: null,
    may: 'lib_channels.mayAskPublish',
    deliver: [{ op: 'channels.publish-done', param: 'channel' }],
    instruction:
      "Publish one channel's menu where no API reaches it. channels.get --channel {channel_id}: provider, settings, the note. channels.menu --channel {channel_id}: items with their price at the channel's level, refs (the PLU or id to use), modifiers, what is 86, the hours. Make the platform's merchant portal match with your own tools, item by item; keep each ref as the external id. Never change prices beyond channels.menu. Deliver: channels.publish-done --channel {channel_id} --result published --note \"{what changed}\"; unreachable: --result failed --note \"{why}\".",
    recipe: [
      "Publish a channel's menu by hand (channel_publish). The note says what to change.",
      "1) channels.get --channel {channel_id} answers the channel: provider, name, status, price_level, menus, hours, options and its sync log.",
      "2) channels.menu --channel {channel_id} answers the menu as the channel sells it: categories with items { name, price_minor at the channel level, ref (PLU or id), modifier groups, eighty_six }, and the hours.",
      "3) Make the platform's merchant portal match with your own tools; keep each ref as the item's external id. Never change prices beyond what channels.menu says.",
      "4) channels.publish-done --channel {channel_id} --result published --note \"{what changed}\"; when you cannot reach the portal: --result failed --note \"{why}\".",
    ],
  },
  {
    job: 'payout_reconcile',
    first: { op: 'payouts.get', param: 'payout' },
    param: 'payout_id',
    collection: 'channel_payouts',
    record: 'payout',
    label: 'filename',
    outlet: 'outlet',
    cooldown: 15,
    title: 'Reconcile a payout statement',
    automatic: { key: 'payout_reconcile_on_import', label: 'When a payout statement is imported', tip: 'Your AI agent matches the lines plain code could not, checks the commission against the channel rate and notes disputes. Adjustments come to you as proposals.' },
    deliver: [{ op: 'payouts.finish', param: 'payout' }],
    instruction:
      "Reconcile one payout statement. payouts.get --payout {payout_id}: lines with order reference, gross, commission, fees, net, the matched order, the expected commission and a flag. Unmatched: channel-orders.list --channel {channel} --show all --day {day}, then payouts.match --payout {payout_id} --matches '[{\"line\":3,\"order\":\"<id>\"}]'. Over the rate, paid twice or missing: payouts.dispute --payout {payout_id} --line 3 --reason \"...\"; a correction: payouts.adjust (a proposal). Never invent an order or an amount. Deliver: payouts.finish --payout {payout_id} --note \"{matched, flagged, disputed, difference}\".",
    recipe: [
      "Reconcile one payout (payout_reconcile).",
      "1) payouts.get --payout {payout_id} answers the payout with lines [{ line, order_ref, day, gross_minor, commission_minor, fees_minor, net_minor, order, expected_commission_minor, flag }].",
      "2) Unmatched lines: channel-orders.list --channel {channel id} --show all --day {day}; then payouts.match --payout {payout_id} --matches '[{\"line\":3,\"order\":\"<channel order id>\",\"note\":\"same total\"}]'.",
      "3) A commission or fee over the rate, an order paid twice or missing: payouts.dispute --payout {payout_id} --line 3 --reason \"{what}\" --amount 4.50; a correction the payout should carry: payouts.adjust --payout {payout_id} --kind commission --amount -3.20 --note \"{why}\" (a proposal).",
      "4) payouts.finish --payout {payout_id} --note \"{matched, flagged, disputed, the difference in total}\". Never invent an order or an amount.",
    ],
  },
];
