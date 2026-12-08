/**
 * Catalog: the fiscal layer of an outlet (phase6-contract 2). Where the
 * outlet's rule pack says a fiscal device or e-document service is required
 * and none is connected, the register stops until a person connects one or
 * records that a certified till is used alongside. Connecting (credentials),
 * the till alongside, disconnecting and tests are people only; credentials
 * are sealed and never answered. The month close: a person asks your AI
 * agent for a checklist (month_close_review); nothing is filed.
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const B = (desc, extra) => Object.assign({ type: 'boolean', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
const OUTLET = S('Outlet id, name or code (default: the current outlet)');
const MONTH = S('Month YYYY-MM (default: last month)');
const PERIOD = S('Month close id (fiscal.periods), or give outlet and month');

module.exports = [
  { name: 'fiscal.status', method: 'GET', fn: 'lib_fiscal_ops.statusOp', perm: 'admin:view|money:view|register:view', effect: 'read', desc: "An outlet's fiscal duty (pack, reason, sources), providers that meet it, the connection, a till alongside, outages, failed signatures.", params: { outlet: OUTLET } },
  { name: 'fiscal.journal', method: 'GET', fn: 'lib_fiscal_ops.journalOp', perm: 'admin:view|money:view', effect: 'read', desc: 'Recent signing transactions (receipt, order, refund): number, counter, times, errors.', params: { outlet: OUTLET, state: S('failed, finished, active or cancelled', { enum: ['failed', 'finished', 'active', 'cancelled'] }), limit: N('Rows (default 40)'), offset: N('Rows to skip') } },
  {
    name: 'fiscal.connect',
    method: 'POST',
    fn: 'lib_fiscal_ops.connectOp',
    perm: 'admin:full',
    agent: 'deny',
    effect: 'confirm',
    desc: "Connect the outlet's provider (PIN): fiskaly sets up a TSS and client; MyInvois checks the taxpayer.",
    params: {
      outlet: OUTLET,
      provider: S('fiskaly or myinvois', { required: true, enum: ['fiskaly', 'myinvois'] }),
      api_key: S('fiskaly API key', { secret: true }),
      api_secret: S('fiskaly API secret', { secret: true }),
      tss_id: S('fiskaly: a TSS already set up (with tse_client_id)'),
      tse_client_id: S('fiskaly: its client id'),
      client_id: S('MyInvois client id', { secret: true }),
      client_secret: S('MyInvois client secret', { secret: true }),
      env: S('MyInvois: sandbox or production', { enum: ['sandbox', 'production'] }),
      tin: S('Taxpayer TIN'),
      brn: S('Business registration number'),
      sst: S('SST registration (empty: none)'),
      ttx: S('Tourism tax registration'),
      msic: S('MSIC code, e.g. 56101'),
      activity: S('Business activity'),
      name: S('Registered name'),
      phone: S('Phone'),
      email: S('Email'),
      address1: S('Address line'),
      address2: S('Address line 2'),
      city: S('City'),
      postcode: S('Postcode'),
      state: S('State code 01 to 17'),
      cutoff_day: N('Last day of the next month a buyer may ask (1 to 6, default 3)'),
      delivery: S('include or exclude delivery-platform orders from consolidation', { enum: ['include', 'exclude'] }),
      tax_type: S('Tax type of taxed sales: 02 service tax (default), 01, 06, E', { enum: ['02', '01', '06', 'E'] }),
      intermediary: B('The client id is an intermediary acting for this TIN'),
    },
  },
  {
    name: 'fiscal.settings',
    method: 'POST',
    fn: 'lib_fiscal_ops.settingsOp',
    perm: 'admin:full',
    agent: 'deny',
    effect: 'confirm',
    desc: 'E-invoice outlet details and rules (PIN): taxpayer, cut-off day, delivery orders, tax type.',
    params: { outlet: OUTLET, tin: S('TIN'), brn: S('Registration'), sst: S('SST'), ttx: S('Tourism tax'), msic: S('MSIC'), activity: S('Activity'), name: S('Name'), phone: S('Phone'), email: S('Email'), address1: S('Address'), address2: S('Address 2'), city: S('City'), postcode: S('Postcode'), state: S('State code'), cutoff_day: N('1 to 6'), delivery: S('include or exclude', { enum: ['include', 'exclude'] }), tax_type: S('02, 01, 06 or E', { enum: ['02', '01', '06', 'E'] }), intermediary: B('Intermediary') },
  },
  { name: 'fiscal.disconnect', method: 'POST', fn: 'lib_fiscal_ops.disconnectOp', perm: 'admin:full', agent: 'deny', effect: 'confirm', desc: 'Disconnect the provider and forget its credentials (PIN).', params: { outlet: OUTLET } },
  { name: 'fiscal.external', method: 'POST', fn: 'lib_fiscal_ops.externalOp', perm: 'admin:full', agent: 'deny', effect: 'confirm', desc: 'Record that a certified till is used alongside (PIN): this app then keeps non-fiscal records.', params: { outlet: OUTLET, on: B('true records it (default), false takes it back'), note: S('Which till') } },
  { name: 'fiscal.test', method: 'POST', fn: 'lib_fiscal_ops.testOp', perm: 'admin:full', agent: 'deny', effect: 'write', desc: 'Try the connection: a zero training signature, or a sign-in and TIN check.', params: { outlet: OUTLET } },
  { name: 'fiscal.retry', method: 'POST', fn: 'lib_fiscal_ops.retryOp', perm: 'admin:edit|money:edit', agent: 'deny', effect: 'write', desc: "Sign now what failed (signed late, with the device's own times).", params: { outlet: OUTLET } },
  { name: 'fiscal.periods', method: 'GET', fn: 'lib_fiscal_ops.periodsOp', perm: 'money:view|admin:view', effect: 'read', desc: 'Month closes of an outlet.', params: { outlet: OUTLET } },
  { name: 'fiscal.period', method: 'GET', fn: 'lib_fiscal_ops.periodOp', perm: 'money:view|admin:view', effect: 'read', desc: 'A month close: sales, open days, exceptions, signatures, e-invoices, the checklist.', params: { period: PERIOD, outlet: OUTLET, month: MONTH } },
  { name: 'fiscal.period-ask', method: 'POST', fn: 'lib_fiscal_ops.periodAskOp', perm: 'money:view|admin:view', agent: 'deny', effect: 'write', desc: 'Ask your AI agent to review a month close (once a month).', params: { period: PERIOD, outlet: OUTLET, month: MONTH, note: S('What to look at') } },
  {
    name: 'fiscal.period-save',
    method: 'POST',
    fn: 'lib_fiscal_ops.periodSaveOp',
    perm: 'money:edit|admin:edit',
    effect: 'write',
    desc: 'Save a month close checklist; nothing is filed.',
    params: {
      period: PERIOD,
      outlet: OUTLET,
      month: MONTH,
      items: S('JSON list [{"area":"consolidation|einvoices|fiscal|tips|payroll|counts|variance|cash|days|other","state":"done|todo|attention","text":"one line"}]', { required: true, example: '\'[{"area":"tips","state":"todo","text":"Approve the tip run of 24 to 30 Nov"}]\'' }),
      summary: S('Two or three sentences'),
    },
  },
];
