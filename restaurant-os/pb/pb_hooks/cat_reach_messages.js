/**
 * Catalog: messaging (phase2-contract 1): providers, send windows, prices,
 * every message sent or blocked. Provider keys are written by people and
 * never read back; your AI agent never messages guests itself.
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});

module.exports = [
  {
    name: 'messages.list',
    method: 'GET',
    fn: 'lib_messaging.listOp',
    perm: 'reach:view|guests:view',
    effect: 'read',
    desc: 'Messages newest first with status (sent, queued, failed, blocked and why), channel, purpose, cost; filters guest, campaign, status, channel, purpose.',
    params: { guest: S('Guest id'), campaign: S('Campaign id'), status: S('queued, sent, failed or blocked'), channel: S('sms, whatsapp or email'), purpose: S('transactional, feedback or marketing'), limit: N('Rows (default 50)'), offset: N('Rows to skip') },
  },
  {
    name: 'messages.settings',
    method: 'GET',
    fn: 'lib_messaging.getOp',
    perm: 'reach:view',
    effect: 'read',
    desc: 'Messaging setup: providers per channel (never their keys), send windows and prices per outlet, each outlet country\'s rules, the low score mark, the gap between offers and the monthly budget.',
    params: {},
  },
  {
    name: 'messages.settings-save',
    method: 'POST',
    fn: 'lib_messaging.saveOp',
    perm: 'reach:full',
    agent: 'deny',
    effect: 'write',
    desc: 'Save messaging setup: email (on, sender, SMTP), sms (twilio or none, account, from), whatsapp (meta or none, phone number id, templates), windows, costs per outlet, options (low_at, gap_days).',
    params: { email: S('JSON {"on":true,"from_name":"","from_address":"","smtp":{"host":"","port":587,"username":"","password":"","tls":false}} (kept out of the audit: it may hold the SMTP password)', { secret: true }), sms: S('JSON {"provider":"twilio","account":"AC...","from":"+60..."}'), whatsapp: S('JSON {"provider":"meta","phone_number_id":"","business_id":"","templates":{"marketing":{"name":"","language":"en"},"utility":{"name":"","language":"en"}}}'), windows: S('JSON {"<outlet id>":{"from":"09:00","to":"20:00"}}'), costs: S('JSON {"<outlet id>":{"sms":8,"whatsapp_marketing":35,"whatsapp_utility":6}} in minor units'), options: S('JSON {"low_at":3,"gap_days":2}') },
  },
  {
    name: 'messages.set-key',
    method: 'POST',
    fn: 'lib_messaging.setKeyOp',
    perm: 'reach:full',
    agent: 'deny',
    effect: 'write',
    desc: 'Save a provider\'s secret key, sealed (the Twilio auth token for SMS, the Meta access token for WhatsApp); empty removes it. It is never shown again.',
    params: { channel: S('sms or whatsapp', { required: true }), key: S('The secret key', { secret: true }) },
  },
  {
    name: 'messages.test',
    method: 'POST',
    fn: 'lib_messaging.testOp',
    perm: 'reach:full',
    agent: 'deny',
    effect: 'write',
    desc: 'Send one test message now to a phone or an email and answer what happened.',
    params: { channel: S('sms, whatsapp or email', { required: true }), to: S('Phone number or email', { required: true }), outlet: S('Outlet id') },
  },
  {
    name: 'messages.preview',
    method: 'GET',
    fn: 'lib_messaging.previewOp',
    perm: 'reach:view',
    effect: 'read',
    desc: 'What a guest would get for a text: the country prefix, the sender, the opt-out line, SMS parts and price, the send window, and any rule it breaks (a link in a Malaysian promotional SMS).',
    params: { text: S('The message', { required: true }), channel: S('sms, whatsapp or email'), purpose: S('marketing, feedback or transactional'), subject: S('Email subject'), outlet: S('Outlet id'), guest: S('A guest to fill {first_name}') },
  },
  {
    name: 'messages.retry',
    method: 'POST',
    fn: 'lib_messaging.retryOp',
    perm: 'reach:edit',
    agent: 'deny',
    effect: 'write',
    desc: 'Send a failed or blocked message again (consent and the rules are checked again).',
    params: { message: S('Message id', { required: true }) },
  },
];
