/**
 * Catalog: campaigns and slow shifts (phase2-contract 1, BUILD_SPEC 8).
 * Your AI agent drafts; sending is proposed (recipients, consent, cost,
 * budget); a person sends directly.
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
const CAMPAIGN = S('Campaign id', { required: true });
const AUDIENCE = S('JSON {"preset":"everyone|regulars|first_timers|lapsed|birthdays|vip|happy","tags":[],"visits_min":0,"visits_max":0,"last_visit_within":0,"last_visit_over":0,"spend_min_minor":0,"outlet_only":true}');

module.exports = [
  {
    name: 'campaigns.list',
    method: 'GET',
    fn: 'lib_campaigns.listOp',
    perm: 'reach:view',
    effect: 'read',
    desc: 'Campaigns newest first: channel, audience, status (draft, proposed, scheduled, sent, cancelled), the estimate and what was sent, with the month\'s budget.',
    params: { status: S('all, draft, scheduled, sent or cancelled'), limit: N('Rows (default 50)'), offset: N('Rows to skip') },
  },
  {
    name: 'campaigns.get',
    method: 'GET',
    fn: 'lib_campaigns.getOp',
    perm: 'reach:view',
    effect: 'read',
    desc: 'One campaign with its live estimate: recipients with consent, without consent, without an address, recently messaged, the cost, the budget left, the words guests get and any rule it breaks.',
    params: { campaign: CAMPAIGN },
  },
  {
    name: 'campaigns.audience',
    method: 'GET',
    fn: 'lib_campaigns.audienceOp',
    perm: 'reach:view',
    effect: 'read',
    desc: 'Estimate a campaign being written (nothing saved): recipients, consent, cost, budget and the words guests get.',
    params: { outlet: S('Outlet id'), channel: S('sms, whatsapp or email'), audience: AUDIENCE, body: S('The message'), subject: S('Email subject') },
  },
  {
    name: 'campaigns.save',
    method: 'POST',
    fn: 'lib_campaigns.saveOp',
    perm: 'reach:edit',
    undo: 'lib_campaigns.undoSave',
    effect: 'write',
    desc: 'Make or change a draft campaign: name, outlet, channel, audience, subject, body ({first_name}, {outlet}, {day} fill in), offer. Nothing is sent.',
    params: { campaign: S('Campaign id (empty makes one)'), outlet: S('Outlet id'), name: S('Name'), channel: S('sms, whatsapp or email'), audience: AUDIENCE, subject: S('Email subject'), body: S('The message'), offer: S('JSON {"name":"Free dessert"} (optional)') },
  },
  {
    name: 'campaigns.send',
    method: 'POST',
    fn: 'lib_campaigns.sendOp',
    perm: 'reach:edit',
    agent: 'propose',
    kind: 'reach',
    preview: 'lib_campaigns.sendPreview',
    guard: 'lib_campaigns.sendGuard',
    effect: 'write',
    desc: 'Send a campaign now or at a time to the guests who agreed; refused over the monthly budget or when a rule is broken.',
    params: { campaign: CAMPAIGN, at: S('When, ISO time (empty: now)') },
  },
  {
    name: 'campaigns.cancel',
    method: 'POST',
    fn: 'lib_campaigns.cancelOp',
    perm: 'reach:edit',
    effect: 'write',
    desc: 'Cancel a draft or scheduled campaign; messages not out yet are not sent.',
    params: { campaign: CAMPAIGN },
  },
  {
    name: 'campaigns.delete',
    method: 'POST',
    fn: 'lib_campaigns.deleteOp',
    perm: 'reach:edit',
    destructive: true,
    effect: 'write',
    desc: 'Remove a draft or cancelled campaign that sent nothing (your AI agent: only its own).',
    params: { campaign: CAMPAIGN },
  },
  {
    name: 'campaigns.ask',
    method: 'POST',
    fn: 'lib_campaigns.askOp',
    perm: 'reach:edit',
    agent: 'deny',
    effect: 'write',
    desc: 'Draft with your AI agent (campaign_draft): on a campaign, or a new draft for an outlet or a slow shift.',
    params: { campaign: S('Campaign id (empty makes a draft)'), outlet: S('Outlet id'), name: S('Name of the new draft'), slow_shift: S('Slow shift id'), note: S('What the person wants') },
  },
  {
    name: 'campaigns.slow-shifts',
    method: 'GET',
    fn: 'lib_reach.slowShiftsOp',
    perm: 'reach:view',
    effect: 'read',
    desc: 'Slow shifts found ahead (booked covers against capacity) from a week ago on, with their campaign.',
    params: {},
  },
];
