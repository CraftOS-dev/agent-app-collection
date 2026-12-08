/**
 * Catalog: consent per channel and purpose, and loyalty (phase2-contract 1).
 * Granting consent is recorded by people; anyone may revoke it. Points move
 * at the register (people) or by hand with a reason (people).
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
const B = (desc, extra) => Object.assign({ type: 'boolean', desc: desc }, extra || {});
const GUEST = S('Guest id', { required: true });
const EDIT = 'guests:edit|register:edit';

module.exports = [
  {
    name: 'consent.grant',
    method: 'POST',
    fn: 'lib_guests_consent.grantOp',
    perm: EDIT,
    device: true,
    agent: 'deny',
    effect: 'write',
    desc: 'Record that a guest said yes to messages on a channel for a purpose (marketing offers, or feedback after a visit), with the words they were shown.',
    params: { guest: GUEST, channel: S('sms, whatsapp or email', { required: true }), purpose: S('marketing or feedback', { required: true }), source: S('Where, e.g. At the register'), wording: S('The question the guest agreed to'), proof: S('Who recorded it or how'), outlet: S('Outlet id') },
  },
  {
    name: 'consent.revoke',
    method: 'POST',
    fn: 'lib_guests_consent.revokeOp',
    perm: EDIT,
    device: true,
    effect: 'write',
    desc: 'Record that a guest wants no more messages on a channel (or all) for a purpose (or all). Honoured at once, queued messages included.',
    params: { guest: GUEST, channel: S('sms, whatsapp, email or all', { required: true }), purpose: S('marketing, feedback or all', { required: true }), source: S('How the guest asked'), outlet: S('Outlet id') },
  },
  {
    name: 'consent.reply',
    method: 'POST',
    fn: 'lib_guests_consent.replyOp',
    perm: 'guests:edit|reach:edit',
    effect: 'write',
    desc: 'A guest\'s reply to a message: when the whole reply is an opt-out word of the country (STOP, UNSUBSCRIBE and local words), that channel is revoked for every guest with that phone.',
    params: { text: S('The reply as received', { required: true }), channel: S('sms or whatsapp'), guest: S('Guest id'), phone: S('The phone it came from (when no guest)') },
  },
  {
    name: 'loyalty.program',
    method: 'GET',
    fn: 'lib_loyalty.programOp',
    perm: 'reach:view|guests:view',
    effect: 'read',
    desc: 'The loyalty program (earning per visit or per unit spent, tiers, rewards, birthday reward, outlets), members and points out.',
    params: {},
  },
  {
    name: 'loyalty.program-save',
    method: 'POST',
    fn: 'lib_loyalty.programSaveOp',
    perm: 'reach:full',
    agent: 'propose',
    kind: 'guests',
    effect: 'write',
    desc: 'Make or change the loyalty program: name, active, earn (visit or spend), earn_rate, tiers [{name,min_points}], rewards [{name,points,kind amount|item,value_minor|item}], birthday_reward, outlets.',
    params: { name: S('Program name'), active: B('On or off'), earn: S('visit or spend'), earn_rate: N('Points per visit, or per unit of currency spent'), tiers: S('JSON list [{"name":"Silver","min_points":10}]'), rewards: S('JSON list [{"name":"10 off","points":10,"kind":"amount","value_minor":1000}]'), birthday_reward: S('JSON {"name":"Free dessert","kind":"item","item":"<menu item id>"} or {}'), outlets: S('JSON list of outlet ids (empty: every outlet), e.g. ["<outlet id>"]') },
  },
  {
    name: 'loyalty.balance',
    method: 'GET',
    fn: 'lib_loyalty.balanceOp',
    perm: 'guests:view|register:view',
    device: true,
    effect: 'read',
    desc: 'A guest\'s points, tier, the next tier, the rewards they can take now and their open offers.',
    params: { guest: GUEST },
  },
  {
    name: 'loyalty.redeem',
    method: 'POST',
    fn: 'lib_loyalty.redeemOp',
    perm: 'register:edit',
    device: true,
    agent: 'deny',
    effect: 'write',
    desc: 'Turn a reward (points) or an offer into a discount on an open check (reason loyalty); the guest goes on the check.',
    params: { guest: GUEST, check: S('Open check id', { required: true }), reward: S('Reward code (loyalty.balance)'), offer: S('Offer code (loyalty.balance)'), expected_version: N('The check version you saw') },
  },
  {
    name: 'loyalty.adjust',
    method: 'POST',
    fn: 'lib_loyalty.adjustOp',
    perm: 'guests:full',
    agent: 'deny',
    effect: 'write',
    desc: 'Add or take points by hand, with the reason.',
    params: { guest: GUEST, points: N('Points to add (negative to take)', { required: true }), reason: S('Why', { required: true }) },
  },
  {
    name: 'loyalty.moves',
    method: 'GET',
    fn: 'lib_loyalty.movesOp',
    perm: 'guests:view',
    effect: 'read',
    desc: 'A guest\'s points ledger, newest first: earn, redeem, adjust, with the check and the reason.',
    params: { guest: GUEST, limit: N('Rows (default 50)'), offset: N('Rows to skip') },
  },
];
