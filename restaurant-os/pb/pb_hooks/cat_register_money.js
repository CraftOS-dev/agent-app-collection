/**
 * Catalog: check operations that move money (people only; your AI agent
 * never pays, voids, discounts, comps or reopens). Voids after sending,
 * discounts over the role's limit, comps over its amount, taking a payment
 * off and reopening a paid check ask a manager's approval at the point of
 * action (409 needs_approval, then the same call with approver,
 * approver_pin and reason).
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
const B = (desc, extra) => Object.assign({ type: 'boolean', desc: desc }, extra || {});
const CHECK = S('Check id', { required: true });
const VERSION = N('The check version you saw; an older one is refused as stale');

module.exports = [
  {
    name: 'checks.void-line',
    method: 'POST',
    fn: 'lib_checks_money.voidLineOp',
    perm: 'register:edit|service:edit',
    device: true,
    agent: 'deny',
    approve: 'void_fired',
    approve_in: 'handler',
    effect: 'write',
    desc: 'Void a sent line (or qty of it). A manager approves unless the role may void after firing. The kitchen sees it struck through.',
    params: { check: CHECK, line: S('Line id', { required: true }), qty: N('How many to void (default all)'), void_reason: S('Reason code (approve.reasons --rule void_fired)'), expected_version: VERSION },
  },
  {
    name: 'checks.void',
    method: 'POST',
    fn: 'lib_checks_money.voidOp',
    perm: 'register:edit|service:edit',
    device: true,
    agent: 'deny',
    approve: 'void_fired',
    approve_in: 'handler',
    effect: 'write',
    desc: 'Void a whole open check without payments. A manager approves when anything was sent.',
    params: { check: CHECK, void_reason: S('Reason code (approve.reasons --rule void_fired)'), expected_version: VERSION },
  },
  {
    name: 'checks.discount',
    method: 'POST',
    fn: 'lib_checks_money.discountOp',
    perm: 'register:edit',
    device: true,
    agent: 'deny',
    approve: 'discount_over',
    approve_in: 'handler',
    effect: 'write',
    desc: 'A discount on a line or the whole check: a preset, or kind pct with value, or kind amount with amount. Over the role\'s percentage a manager approves. remove true takes it off.',
    params: { check: CHECK, line: S('Line id (default: the whole check)'), preset: S('Discount preset id'), kind: S('pct or amount', { enum: ['pct', 'amount'] }), value: N('Percent off'), amount: S('Money off, e.g. 5.00'), name: S('A name for it'), remove: B('Take the discount off'), expected_version: VERSION },
  },
  {
    name: 'checks.comp',
    method: 'POST',
    fn: 'lib_checks_money.compOp',
    perm: 'register:edit',
    device: true,
    agent: 'deny',
    approve: 'comp_over',
    approve_in: 'handler',
    effect: 'write',
    desc: 'Give lines free (comp). Over the role\'s comp amount a manager approves. remove true takes the comp off.',
    params: { check: CHECK, line: S('Line id'), lines: S('JSON list of line ids, e.g. ["<line id>","<line id>"]'), comp_reason: S('Reason code (approve.reasons --rule comp_over)'), remove: B('Take the comp off'), expected_version: VERSION },
  },
  {
    name: 'checks.pay',
    method: 'POST',
    fn: 'lib_checks_money.payOp',
    perm: 'register:edit',
    device: true,
    agent: 'deny',
    effect: 'write',
    desc: 'Take payments on a check: split tenders, tips, change (cash pays what was handed over; the rest is rounded to the smallest coin when cash settles it). The check closes into its sale when nothing is left. key makes a repeat harmless; expected_total refuses a total that moved.',
    params: {
      check: CHECK,
      payments: S('JSON list [{"tender":"card","amount_minor":2500,"tip_minor":300,"ref":"auth 1234"},{"tender":"cash","tendered_minor":5000}]'),
      key: S('A key for this payment attempt (a repeat with the same key changes nothing)'),
      expected_total: N('The total in minor units you showed the guest'),
      expected_version: VERSION,
    },
  },
  {
    name: 'checks.void-payment',
    method: 'POST',
    fn: 'lib_checks_money.voidPaymentOp',
    perm: 'register:edit',
    device: true,
    agent: 'deny',
    approve: 'refund',
    effect: 'write',
    desc: 'Take a payment off an open check (money goes back to the guest: a manager approves unless the role may refund).',
    params: { check: CHECK, payment: S('Payment id', { required: true }), expected_version: VERSION },
  },
  {
    name: 'checks.reopen',
    method: 'POST',
    fn: 'lib_checks_money.reopenOp',
    perm: 'register:edit',
    device: true,
    agent: 'deny',
    approve: 'reopen_check',
    effect: 'write',
    desc: 'Reopen a paid check while its trading day is open (a manager approves unless the role may). Its sale is reversed; closing again writes a new sale.',
    params: { check: CHECK },
  },
];
