/**
 * Catalog: payout statements of the platforms (CSV), matched to their
 * orders with the commission against each channel's rate. Your AI agent
 * reconciles (payout_reconcile): matches, notes, disputes and finishes;
 * an adjustment from it is a proposal.
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
const B = (desc) => ({ type: 'boolean', desc: desc });
const OUTLET = S('Outlet id, name or code (default the current one)');
const PAYOUT = S('Payout id (payouts.list)', { required: true });
const READ = 'channels:view|money:view';

module.exports = [
  { name: 'payouts.list', method: 'GET', fn: 'lib_channels_payouts.listOp', perm: READ, effect: 'read', desc: 'Payout statements with totals, matched, flagged and status.', params: { outlet: OUTLET, channel: S('One channel'), limit: N('At most') } },
  { name: 'payouts.get', method: 'GET', fn: 'lib_channels_payouts.getOp', perm: READ, effect: 'read', desc: 'A payout with every line: order, amounts, match, expected commission, flag.', params: { payout: PAYOUT } },
  { name: 'payouts.file', method: 'GET', fn: 'lib_channels_payouts.fileOp', perm: READ, effect: 'read', desc: 'The statement file as imported: your AI agent gets { path, name, mime, size } and, for a text file (CSV) of 64 KB or less, its content inline.', params: { payout: PAYOUT } },
  { name: 'payouts.summary', method: 'GET', fn: 'lib_channels_payouts.summaryOp', perm: READ, effect: 'read', desc: 'Per channel over a period: sales (paid through the platform and paid here), gross, commission, fees, net, expected commission.', params: { outlet: OUTLET, from: S('YYYY-MM-DD'), to: S('YYYY-MM-DD') } },
  { name: 'payouts.preview', method: 'POST', fn: 'lib_channels_payouts.previewOp', perm: 'channels:edit', effect: 'write', files: ['file'], desc: "A statement's columns and first lines, with last time's columns.", params: { channel: S('Channel id', { required: true }), csv: S('CSV text (or a file, or path)'), path: S('Absolute path (your AI agent)') } },
  {
    name: 'payouts.import',
    method: 'POST',
    fn: 'lib_channels_payouts.importOp',
    perm: 'channels:edit',
    effect: 'write',
    files: ['file'],
    desc: 'Import a statement: mapping names the column of order, day, gross, commission, fees, net. Lines match orders by id.',
    params: { channel: S('Channel id', { required: true }), csv: S('CSV text (or a file, or path)'), path: S('Absolute path (your AI agent)'), mapping: S('JSON {order, day, gross, commission, fees, net: the CSV column for each, date_format: ymd|dmy|mdy}, e.g. {"order":"Order ID","day":"Date","gross":"Subtotal","commission":"Commission","net":"Payout","date_format":"dmy"}', { required: true }), filename: S('File name'), period_from: S('YYYY-MM-DD'), period_to: S('YYYY-MM-DD') },
  },
  { name: 'payouts.match', method: 'POST', fn: 'lib_channels_payouts.matchOp', perm: 'channels:edit', effect: 'write', desc: 'Match lines to orders (an empty order unmatches).', params: { payout: PAYOUT, matches: S('JSON list [{line: payout line index, order: channel order id, note}], e.g. [{"line":3,"order":"<order id>","note":"matched by hand"}]', { required: true }) } },
  { name: 'payouts.dispute', method: 'POST', fn: 'lib_channels_payouts.disputeOp', perm: 'channels:edit', effect: 'write', desc: 'Mark a line to claim from the platform (or withdraw it).', params: { payout: PAYOUT, line: N('Line number', { required: true }), reason: S('Why'), amount: S('Amount to claim, e.g. 4.50', { money: true }), withdraw: B('Withdraw the claim') } },
  { name: 'payouts.adjust', method: 'POST', fn: 'lib_channels_payouts.adjustOp', perm: 'channels:edit', agent: 'propose', kind: 'channels', effect: 'write', desc: 'Record an adjustment the payout should carry (commission, fee, refund, other).', params: { payout: PAYOUT, kind: S('Kind', { enum: ['commission', 'fee', 'refund', 'other'] }), amount: S('Amount, e.g. -3.20', { money: true,  required: true }), note: S('What for', { required: true }), line: N('Line number') } },
  { name: 'payouts.finish', method: 'POST', fn: 'lib_channels_payouts.finishOp', perm: 'channels:edit', effect: 'write', desc: 'Reconciled (disputed while a claim is open). Closes payout_reconcile.', params: { payout: PAYOUT, note: S('Summary') } },
  { name: 'payouts.reconcile', method: 'POST', fn: 'lib_channels_payouts.reconcileOp', perm: 'channels:edit', agent: 'deny', effect: 'write', desc: 'Ask your AI agent to reconcile a payout.', params: { payout: PAYOUT, note: S('What to look at') } },
  { name: 'payouts.remove', method: 'POST', fn: 'lib_channels_payouts.removeOp', perm: 'channels:full', agent: 'deny', destructive: true, effect: 'write', desc: 'Remove an imported statement.', params: { payout: PAYOUT } },
];
