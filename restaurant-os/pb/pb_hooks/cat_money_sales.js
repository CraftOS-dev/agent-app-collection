/**
 * Catalog: the sales record (write-once sales with gapless numbers and a
 * hash chain per outlet), receipts, refunds and the chain check.
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
const B = (desc, extra) => Object.assign({ type: 'boolean', desc: desc }, extra || {});
const SALE = S('Sale id or receipt number, e.g. BGS-000123', { required: true });
const READ = 'register:view|money:view|reports:view';

module.exports = [
  {
    name: 'sales.get',
    method: 'GET',
    fn: 'lib_sales.getOp',
    perm: READ,
    device: true,
    effect: 'read',
    desc: 'One sale with its lines (net, tax, discounts, comps), payments, taxes, header, hash and refunds.',
    params: { sale: SALE },
  },
  {
    name: 'sales.list',
    method: 'GET',
    fn: 'lib_sales.listOp',
    perm: READ,
    device: true,
    effect: 'read',
    desc: 'Sales of an outlet, newest first: a trading day, q (receipt number, table or staff), training true or false.',
    params: { outlet: S('Outlet id, name or code'), day: S('Trading day YYYY-MM-DD'), q: S('Receipt number, table or staff'), training: B('Training sales only (true) or none (false)'), limit: N('Rows (default 50)'), offset: N('Rows to skip') },
  },
  {
    name: 'sales.receipt',
    method: 'GET',
    fn: 'lib_sales.receiptOp',
    perm: READ,
    device: true,
    effect: 'read',
    desc: 'What the receipt of a sale prints: header, lines, taxes, payments, refunds, COPY once printed, TRAINING, and the e-receipt token.',
    params: { sale: SALE },
  },
  {
    name: 'sales.print',
    method: 'POST',
    fn: 'lib_sales.printOp',
    perm: 'register:edit',
    device: true,
    agent: 'deny',
    effect: 'write',
    desc: 'Count a print of a receipt; every print after the first says COPY.',
    params: { sale: SALE },
  },
  {
    name: 'sales.email',
    method: 'POST',
    fn: 'lib_sales.emailOp',
    perm: 'register:edit',
    device: true,
    agent: 'deny',
    effect: 'write',
    desc: 'Email the receipt of a sale to the guest (when the server\'s email is set up).',
    params: { sale: SALE, email: S('The guest\'s email address', { required: true }) },
  },
  {
    name: 'sales.refund',
    method: 'POST',
    fn: 'lib_sales.refundOp',
    perm: 'register:edit',
    device: true,
    agent: 'deny',
    approve: 'refund',
    effect: 'write',
    desc: 'Refund a sale (a manager approves unless the role may refund): lines with quantities, or full true for everything left; to a tender (cash comes out of this drawer).',
    params: { sale: SALE, lines: S('JSON list [{"key":"<sale line key>","qty":1}]'), full: B('Refund everything left'), tender: S('Tender code (default the sale\'s first)'), refund_reason: S('Reason code (approve.reasons --rule refund)'), back_to_stock: S('JSON list of the refunded sale line keys whose stock comes back (stock.refund-lines suggests them); without it the stock settings\' refund reasons decide, e.g. ["<line key>"]') },
  },
  {
    name: 'sales.verify',
    method: 'GET',
    fn: 'lib_sales.verifyOp',
    perm: 'money:view|reports:view',
    effect: 'read',
    desc: 'Check an outlet\'s sales and refunds: every number present once and every hash matching its content and the one before.',
    params: { outlet: S('Outlet id, name or code') },
  },
  {
    name: 'sales.public',
    method: 'GET',
    fn: 'lib_sales.publicOp',
    perm: 'public',
    agent: 'deny',
    effect: 'read',
    desc: 'The e-receipt behind a receipt\'s QR code.',
    params: { token: S('The receipt token', { required: true }) },
  },
];
