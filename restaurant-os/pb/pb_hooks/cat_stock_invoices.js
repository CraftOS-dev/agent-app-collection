/**
 * Catalog: supplier invoices. A person's upload asks your AI agent to read
 * the file (job invoice_capture); your AI agent writes what it read and
 * matches lines directly; posting (prices and stock cost) is a proposal
 * from your AI agent (kind purchasing); a dispute is for people.
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
const B = (desc) => ({ type: 'boolean', desc: desc });
const OUTLET = S('Outlet id, name or code (default the current one)');
const UNDO = 'lib_stock_undo.restore';
const INV = S('Invoice id', { required: true });

module.exports = [
  { name: 'invoices.list', method: 'GET', fn: 'lib_stock_invoices.listOp', perm: 'stock:view', effect: 'read', desc: 'Supplier invoices of an outlet, newest first, with status and price alerts (status open: not posted yet).', params: { outlet: OUTLET, status: S('waiting, read, matched, disputed, posted, failed or open'), limit: N('At most') } },
  { name: 'invoices.get', method: 'GET', fn: 'lib_stock_invoices.getOp', perm: 'stock:view', effect: 'read', desc: "One invoice: lines with their match, price alerts against the last price, what they do to dish margins, the supplier's list to match against.", params: { invoice: INV } },
  { name: 'invoices.file', method: 'GET', fn: 'lib_stock_invoices.fileOp', perm: 'stock:view', effect: 'read', desc: 'The invoice file: your AI agent gets { path, name, mime, size } and, for a text file of 64 KB or less, its content inline; read a photo or PDF at path.', params: { invoice: INV } },
  { name: 'invoices.upload', method: 'POST', fn: 'lib_stock_invoices.uploadOp', perm: 'stock:edit', agent: 'allow', effect: 'write', files: ['file'], desc: "Upload or photograph an invoice (photo or PDF up to 25 MB). A person's upload asks your AI agent to read it.", params: { outlet: OUTLET, supplier: S('Supplier id or name'), order: S('Purchase order id it bills'), note: S('Note'), path: S('Absolute path of the file (your AI agent)') } },
  { name: 'invoices.read', method: 'POST', fn: 'lib_stock_invoices.readOp', perm: 'stock:edit', agent: 'allow', effect: 'write', undo: UNDO, desc: 'Write what an invoice says: lines (name, sku, packs, pack, price per pack), number, day, supplier, order, total. Lines are matched to the supplier list and price movers flagged.', params: { invoice: INV, lines: S('JSON list: [{"name":"Tomatoes 6 kg","sku":"T6","qty":2,"pack":"Case 6 kg","price":"18.40"}]'), number: S('Invoice number'), day: S('Invoice day YYYY-MM-DD'), supplier: S('Supplier id or name'), order: S('Purchase order id'), total: S('Invoice total in major units', { money: true }) } },
  { name: 'invoices.match', method: 'POST', fn: 'lib_stock_invoices.matchOp', perm: 'stock:edit', agent: 'allow', effect: 'write', undo: UNDO, desc: 'Match invoice lines to supplier items, or to stock items (linking them to the supplier with the pack size); set the supplier or order.', params: { invoice: INV, lines: S('JSON list: [{"key":"<line>","supplier_item":"<id>"}] or [{"key":"<line>","item":"<stock item>","pack_qty":6,"pack_unit":"kg"}] or [{"key":"<line>","clear":true}]'), supplier: S('Supplier id or name'), order: S('Purchase order id') } },
  { name: 'invoices.post', method: 'POST', fn: 'lib_stock_invoices.postOp', perm: 'stock:edit', agent: 'propose', kind: 'purchasing', effect: 'write', preview: 'lib_stock_invoices.previewPost', desc: 'Post a matched invoice: supplier prices update, received goods are revalued at the invoice price (or received now), price alerts notify administrators. From your AI agent it is a proposal.', params: { invoice: INV, receive: B('Put the goods into stock now (default when it bills no order)') } },
  { name: 'invoices.dispute', method: 'POST', fn: 'lib_stock_invoices.disputeOp', perm: 'stock:edit', agent: 'deny', effect: 'write', desc: 'Mark an invoice disputed with the reason.', params: { invoice: INV, note: S('What is wrong') } },
  { name: 'invoices.fail', method: 'POST', fn: 'lib_stock_invoices.failOp', perm: 'stock:edit', agent: 'allow', effect: 'write', desc: 'The file cannot be read: say why (the person sees it on the invoice).', params: { invoice: INV, reason: S('Why, and what would help', { required: true }) } },
];
