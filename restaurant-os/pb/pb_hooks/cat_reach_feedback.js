/**
 * Catalog: post-visit feedback (phase2-contract 1). The public page shows
 * the outlet's public review links for every score; low scores also go to a
 * manager. Recovery messages to guests are proposed when your AI agent asks.
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
const FB = S('Feedback id', { required: true });

module.exports = [
  {
    name: 'feedback.list',
    method: 'GET',
    fn: 'lib_feedback.listOp',
    perm: 'reach:view',
    effect: 'read',
    desc: 'Answered feedback: the average score, low scores and response rate for a period, the weekly score for 12 weeks, and the rows (filter all, low, comments, open).',
    params: { outlet: S('Outlet id'), from: S('First day YYYY-MM-DD (default 30 days back)'), to: S('Last day YYYY-MM-DD'), filter: S('all, low, comments or open'), limit: N('Rows (default 60)'), offset: N('Rows to skip') },
  },
  {
    name: 'feedback.get',
    method: 'GET',
    fn: 'lib_feedback.getOp',
    perm: 'reach:view',
    effect: 'read',
    desc: 'One feedback: score, comment, the guest and the visit, the recovery (message, offer, status) and the recovery offer cap.',
    params: { feedback: FB },
  },
  {
    name: 'feedback.public',
    method: 'GET',
    fn: 'lib_feedback.publicOp',
    perm: 'public',
    agent: 'deny',
    effect: 'read',
    desc: 'The guest\'s feedback page by its token: the place, the score given and the public review links (always shown).',
    params: { token: S('The feedback token', { required: true }) },
  },
  {
    name: 'feedback.answer',
    method: 'POST',
    fn: 'lib_feedback.answerOp',
    perm: 'public',
    agent: 'deny',
    effect: 'write',
    desc: 'The guest answers: a score from 1 to 5 and an optional comment (changeable for 24 hours).',
    params: { token: S('The feedback token', { required: true }), score: N('1 to 5'), comment: S('Optional comment') },
  },
  {
    name: 'feedback.ask-recovery',
    method: 'POST',
    fn: 'lib_feedback.askRecoveryOp',
    perm: 'reach:edit',
    agent: 'deny',
    effect: 'write',
    desc: 'Ask your AI agent to draft a recovery for a low score (guest_recovery).',
    params: { feedback: FB, note: S('What the person wants') },
  },
  {
    name: 'feedback.recovery-draft',
    method: 'POST',
    fn: 'lib_feedback.recoveryDraftOp',
    perm: 'reach:edit',
    effect: 'write',
    desc: 'Draft the recovery: a short apology to the guest and, when fitting, an offer for the next visit within the recovery offer cap. Nothing is sent.',
    params: { feedback: FB, message: S('The message to the guest', { required: true }), offer: S('Offer amount in the business currency, e.g. 15.00 (optional)', { money: true }), offer_name: S('What the offer reads, e.g. A dessert on us'), channel: S('sms, whatsapp or email') },
  },
  {
    name: 'feedback.recovery-send',
    method: 'POST',
    fn: 'lib_feedback.recoverySendOp',
    perm: 'reach:edit',
    agent: 'propose',
    kind: 'reach',
    preview: 'lib_feedback.recoveryPreview',
    guard: 'lib_feedback.recoveryGuard',
    effect: 'write',
    desc: 'Send the drafted recovery message to the guest and give the offer (a one-time offer redeemed at the register).',
    params: { feedback: FB },
  },
  {
    name: 'feedback.resolve',
    method: 'POST',
    fn: 'lib_feedback.resolveOp',
    perm: 'reach:edit',
    effect: 'write',
    desc: 'Mark a low score as dealt with (called, settled in person), with a note.',
    params: { feedback: FB, note: S('How it was settled') },
  },
];
