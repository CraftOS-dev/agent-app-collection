/**
 * Catalog: e-invoices (Malaysia's MyInvois). A buyer asks for their own
 * e-invoice from the receipt QR (public); a sale above the limit gets its
 * own; the month's consolidated e-invoice is built by the app; refunds on a
 * valid e-invoice make refund notes. Submitting and cancelling are people
 * only (PIN); your AI agent reads them (buyer ids masked) and may build a
 * month's draft.
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const OUTLET = S('Outlet id, name or code (default: the current outlet)');
const DOC = S('E-invoice id (einvoices.list)', { required: true });
const TOKEN = S('The receipt token from its QR code', { required: true });

module.exports = [
  { name: 'einvoices.list', method: 'GET', fn: 'lib_einvoices.listOp', perm: 'money:view|admin:view', effect: 'read', desc: 'E-invoices of a month, the consolidated draft as it stands (receipts, totals, left out), drafts and invalid ones.', params: { outlet: OUTLET, month: S('YYYY-MM (default this month)') } },
  { name: 'einvoices.get', method: 'GET', fn: 'lib_einvoices.getOp', perm: 'money:view|admin:view', effect: 'read', desc: 'One e-invoice: status, totals, buyer, validation link, errors.', params: { einvoice: DOC } },
  { name: 'einvoices.prepare', method: 'POST', fn: 'lib_einvoices.prepareOp', perm: 'money:edit|admin:edit', effect: 'write', desc: "Build or rebuild a month's consolidated draft; nothing is submitted.", params: { outlet: OUTLET, month: S('YYYY-MM (default last month)') } },
  { name: 'einvoices.submit', method: 'POST', fn: 'lib_einvoices.submitOp', perm: 'money:full|admin:full', agent: 'deny', effect: 'confirm', desc: 'Submit a draft to the tax office (PIN).', params: { einvoice: DOC } },
  { name: 'einvoices.cancel', method: 'POST', fn: 'lib_einvoices.cancelOp', perm: 'money:full|admin:full', agent: 'deny', effect: 'confirm', desc: 'Cancel a valid e-invoice within 72 hours of validation (PIN).', params: { einvoice: DOC, reason: S('Why, as the tax office records it', { required: true }) } },
  { name: 'einvoices.refresh', method: 'POST', fn: 'lib_einvoices.refreshOp', perm: 'money:view|admin:view', effect: 'write', desc: 'Ask the tax office for the status of submitted e-invoices now.', params: { outlet: OUTLET } },
  { name: 'einvoices.request-get', method: 'GET', fn: 'lib_einvoices.requestGetOp', perm: 'public', effect: 'read', desc: "Public: a receipt's e-invoice request page.", params: { token: TOKEN } },
  {
    name: 'einvoices.request',
    method: 'POST',
    fn: 'lib_einvoices.requestOp',
    perm: 'public',
    agent: 'deny',
    effect: 'write',
    desc: "Public: a buyer's details for their own e-invoice; checked and submitted.",
    params: { token: TOKEN, name: S('Buyer name', { required: true }), tin: S('Buyer TIN', { required: true }), id_type: S('NRIC, PASSPORT, BRN or ARMY', { required: true, enum: ['NRIC', 'PASSPORT', 'BRN', 'ARMY'] }), id_value: S('Id number', { required: true }), sst: S('SST registration'), email: S('Email'), phone: S('Phone', { required: true }), address: S('Address', { required: true }), city: S('City', { required: true }), postcode: S('Postcode', { required: true }), state: S('State code', { required: true }) },
  },
];
