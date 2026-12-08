/**
 * Catalog: the channels of an outlet (own online ordering, QR at the table,
 * delivery platforms through adapters) and the channel strip. Credentials,
 * pausing and closing are for people and devices; a settings change or a
 * menu publish from your AI agent is a proposal.
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
const B = (desc) => ({ type: 'boolean', desc: desc });
const OUTLET = S('Outlet id, name or code (default the current one)');
const CH = S('Channel id (channels.list)', { required: true });
const STRIP = 'channels:edit|register:edit|kitchen:edit';

module.exports = [
  { name: 'channels.list', method: 'GET', fn: 'lib_channels.listOp', perm: 'channels:view', effect: 'read', desc: "The outlet's channels: state (open, paused, closed, why), quote, today's orders, sync state, links.", params: { outlet: OUTLET } },
  { name: 'channels.get', method: 'GET', fn: 'lib_channels.getOp', perm: 'channels:view', effect: 'read', desc: 'One channel with its settings and the log of what was sent to the platform.', params: { channel: CH } },
  { name: 'channels.providers', method: 'GET', fn: 'lib_channels.providersOp', perm: 'channels:view', effect: 'read', desc: 'What each provider needs to connect (fields; never secrets).', params: {} },
  { name: 'channels.menu', method: 'GET', fn: 'lib_channels.menuOp', perm: 'channels:view', effect: 'read', desc: 'The menu as the channel sells it: its price level, refs (PLU or id), 86, hours.', params: { channel: CH } },
  { name: 'channels.strip', method: 'GET', fn: 'lib_channels.stripOp', perm: 'channels:view|register:view|kitchen:view', device: true, effect: 'read', desc: 'Every active channel with open or paused, until when, delay and waiting orders.', params: { outlet: OUTLET } },
  {
    name: 'channels.connect',
    method: 'POST',
    fn: 'lib_channels.connectOp',
    perm: 'channels:full',
    agent: 'deny',
    effect: 'write',
    desc: 'Connect a channel. A secret this app makes is answered once (secret_once).',
    params: {
      outlet: OUTLET,
      provider: S('Provider', { required: true, enum: ['own', 'deliverect', 'otter', 'urbanpiper', 'grabfood', 'webhook', 'manual'] }),
      kind: S('Kind', { enum: ['online', 'qr', 'delivery'] }),
      name: S('Name on tickets and reports'),
      settings: S('JSON object of the provider\'s own ids by field key (channels.providers lists each provider\'s fields), e.g. {"location_id":"61f0c2"}'),
      credentials: S('JSON object of the provider\'s credentials by field key (channels.providers lists them), e.g. {"client_id":"abc","client_secret":"xyz"}', { secret: true }),
      secret: S("The provider's signing secret", { secret: true }),
      prep_min: N('Minutes quoted'),
      auto_accept: B('Accept orders by itself'),
      auto_fire: B('Send accepted orders to the kitchen'),
      price_level: S('Price level', { enum: ['default', 'takeaway', 'delivery', 'online'] }),
      commission_bp: N('Commission in basis points (1850 = 18.5%)'),
      tender: S('Tender code platform-paid orders close with'),
    },
  },
  {
    name: 'channels.update',
    method: 'POST',
    fn: 'lib_channels.updateOp',
    perm: 'channels:edit',
    agent: 'propose',
    kind: 'channels',
    diff: { collection: 'channels', id: 'channel', fields: { name: 'name', prep_min: 'prep_min', auto_accept: 'auto_accept', auto_fire: 'auto_fire', price_level: 'price_level', commission_bp: 'commission_bp', order_fee_minor: 'order_fee_minor', tender: 'tender', active: 'active' } },
    effect: 'write',
    desc: 'Change channel settings: name, prep minutes, throttle, auto accept, auto fire, price level, menus, commission, fee, hours, tender, options.',
    params: {
      channel: CH,
      name: S('Name'),
      prep_min: N('Minutes quoted'),
      throttle: N('Orders per 15 minutes (0 = no limit)'),
      auto_accept: B('Accept by itself'),
      auto_fire: B('Send to the kitchen on accept'),
      price_level: S('Price level', { enum: ['default', 'takeaway', 'delivery', 'online'] }),
      menus: S('JSON list of menu ids (empty = all), e.g. ["<menu id>"]'),
      commission_bp: N('Commission, basis points'),
      order_fee_minor: N('Fee per order, minor units'),
      hours: S('JSON list [{dow: 0 Sunday to 6, open: "HH:MM", close: "HH:MM"}] or "outlet" for the outlet\'s hours, e.g. [{"dow":1,"open":"11:00","close":"22:00"}]'),
      tender: S('Tender code'),
      options: S('JSON {text_guest, guest_start, print_new} (true or false each), e.g. {"text_guest":true}'),
      settings: S('JSON of the provider ids channels.providers names for this provider, e.g. {"account_id":"...","location_id":"..."}'),
      active: B('On or off'),
      expected_version: N('The version you saw'),
    },
  },
  { name: 'channels.credentials', method: 'POST', fn: 'lib_channels.credentialsOp', perm: 'channels:full', agent: 'deny', effect: 'write', desc: 'Replace credentials or the signing secret. Never answered back.', params: { channel: CH, credentials: S('JSON object of the credentials by field key (channels.providers lists them), e.g. {"api_key":"..."}', { secret: true }), secret: S('Signing secret', { secret: true }) } },
  { name: 'channels.rotate-secret', method: 'POST', fn: 'lib_channels.rotateOp', perm: 'channels:full', agent: 'deny', effect: 'write', desc: 'A new webhook secret, answered once; the old one stops working.', params: { channel: CH } },
  { name: 'channels.remove', method: 'POST', fn: 'lib_channels.removeOp', perm: 'channels:full', agent: 'deny', destructive: true, effect: 'write', desc: 'Remove a channel; its orders and payouts stay.', params: { channel: CH } },
  { name: 'channels.pause', method: 'POST', fn: 'lib_channels.pauseOp', perm: STRIP, device: true, agent: 'deny', effect: 'write', desc: 'Pause orders for 20 or 40 minutes, the rest of the day, or until a time.', params: { channel: CH, for: S('How long', { enum: ['20', '40', 'day', 'until'] }), until: S('With for until: HH:MM or a timestamp') } },
  { name: 'channels.resume', method: 'POST', fn: 'lib_channels.resumeOp', perm: STRIP, device: true, agent: 'deny', effect: 'write', desc: 'Take orders again now.', params: { channel: CH } },
  { name: 'channels.close', method: 'POST', fn: 'lib_channels.closeOp', perm: STRIP, device: true, agent: 'deny', effect: 'write', desc: 'Closed until someone opens it again.', params: { channel: CH } },
  { name: 'channels.delay', method: 'POST', fn: 'lib_channels.delayOp', perm: STRIP, device: true, agent: 'deny', effect: 'write', desc: 'Minutes added to every quote (guests see only a later time).', params: { channel: CH, minutes: N('The delay (0 clears it)'), add: N('Minutes more (or less)') } },
  { name: 'channels.publish', method: 'POST', fn: 'lib_channels.publishOp', perm: 'channels:edit', agent: 'propose', kind: 'channels', effect: 'write', desc: 'Publish menu, prices and hours: by API where there is one, else your AI agent is asked (channel_publish).', params: { channel: CH, note: S('What to change') } },
  { name: 'channels.publish-done', method: 'POST', fn: 'lib_channels.publishDoneOp', perm: 'channels:edit', effect: 'write', desc: 'The menu was published by hand or with your tools (or failed). Closes channel_publish.', params: { channel: CH, result: S('Outcome', { enum: ['published', 'failed'] }), note: S('What was done, or why not') } },
  { name: 'channels.sync-now', method: 'POST', fn: 'lib_channels.syncNowOp', perm: 'channels:edit', effect: 'write', desc: 'Send what waits for the platform now (failed ones again).', params: { channel: CH } },
  { name: 'channels.push-done', method: 'POST', fn: 'lib_channels.pushDoneOp', perm: STRIP, device: true, agent: 'deny', effect: 'write', desc: 'A change done by hand on a platform tablet.', params: { push: S('The update id (channels.get sync.manual)', { required: true }) } },
];
