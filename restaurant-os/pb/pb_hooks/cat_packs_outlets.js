/**
 * Catalog: an outlet's rules. Its stack is the active packs of its country,
 * its region (exact code) and the city pack its owner chose. Bans (card
 * surcharges, automatic tips, undisclosed fees) hold from the stack whether
 * or not it was applied; Apply writes the dated tax rows and settings.
 * Apply, undo and the outlet's rule settings are people only with the PIN.
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const B = (desc, extra) => Object.assign({ type: 'boolean', desc: desc }, extra || {});
const OUTLET = S('Outlet id, name or code (default: the current outlet)');

module.exports = [
  {
    name: 'outlet-packs.get',
    method: 'GET',
    fn: 'lib_packs_ops.rulesOp',
    perm: 'admin:view',
    effect: 'read',
    desc: 'An outlet\'s rules: the stack (country, state, city), values in force with their pack, bans and confirmations, dated changes to come, what Apply would change, history, sources.',
    params: { outlet: OUTLET },
  },
  {
    name: 'outlet-packs.preview',
    method: 'GET',
    fn: 'lib_packs_ops.previewOp',
    perm: 'admin:view',
    effect: 'read',
    desc: 'What applying a pack (default the deepest of the stack) from a day would change: tax rows added, ended or removed, settings, tenders, legends, labour.',
    params: { outlet: OUTLET, pack: S('Pack record id or code'), from: S('First day, YYYY-MM-DD (default today)') },
  },
  {
    name: 'outlet-packs.apply',
    method: 'POST',
    fn: 'lib_packs_ops.applyOp',
    perm: 'admin:full',
    agent: 'deny',
    effect: 'confirm',
    desc: 'Apply a pack to an outlet from a day (PIN): dated tax rows, tax mode, rounding, tenders, legends, labour settings.',
    params: { outlet: OUTLET, pack: S('Pack record id or code (default the deepest of the stack)'), from: S('First day, YYYY-MM-DD (default today)') },
  },
  {
    name: 'outlet-packs.undo',
    method: 'POST',
    fn: 'lib_packs_ops.undoOp',
    perm: 'admin:full',
    agent: 'deny',
    effect: 'confirm',
    desc: 'Undo an apply (PIN), the latest first: takes back what it wrote.',
    params: { apply: S('The apply id (outlet-packs.get history)', { required: true }) },
  },
  {
    name: 'outlet-packs.settings',
    method: 'POST',
    fn: 'lib_packs_ops.settingsOp',
    perm: 'admin:full',
    agent: 'deny',
    effect: 'confirm',
    desc: 'An outlet\'s rule choices (PIN): its city pack, and that its menu shows the service charge before ordering.',
    params: { outlet: OUTLET, city: S('City pack code, or empty for none'), fee_disclosed: B('The menu shows the mandatory service charge clearly before ordering') },
  },
  {
    name: 'outlet-packs.resolve',
    method: 'GET',
    fn: 'lib_packs_ops.resolveOp',
    perm: 'admin:view',
    effect: 'read',
    desc: 'One domain merged over the outlet\'s stack on a day, each value with the pack it came from.',
    params: { outlet: OUTLET, domain: S('tax, fees, labour, consent, food, payments, documents or fiscal', { required: true, enum: ['tax', 'fees', 'labour', 'consent', 'food', 'payments', 'documents', 'fiscal'] }), day: S('YYYY-MM-DD (default today)') },
  },
  {
    name: 'outlet-packs.check',
    method: 'GET',
    fn: 'lib_packs_ops.checkOp',
    perm: 'admin:view|register:view',
    effect: 'read',
    desc: 'Is an option forbidden at the outlet on a day? The reason, the pack and its source.',
    params: {
      outlet: OUTLET,
      option: S('card_surcharge, auto_tip, undisclosed_fee, service_charge or service_charge_on_takeaway', { required: true, enum: ['card_surcharge', 'auto_tip', 'undisclosed_fee', 'service_charge', 'service_charge_on_takeaway'] }),
      day: S('YYYY-MM-DD (default today)'),
      scope: S('A card network or kind (visa, amex, eftpos, debit), or fast_food'),
    },
  },
];
