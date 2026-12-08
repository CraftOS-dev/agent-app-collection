/**
 * Fiscal housekeeping (plain code, never a trigger): every minute, failed
 * signatures get another try once their time comes (a TSE that answers
 * again signs them late), submitted e-invoices are asked about, and buyers'
 * requests the tax office could not take are sent again; every morning
 * (01:07 UTC) the month's consolidated e-invoice draft is built after the
 * cut-off day and the administrators are reminded until it is submitted.
 */
module.exports = [
  { name: 'fiscal_minute', schedule: '* * * * *', fn: 'lib_fiscal.minute' },
  { name: 'fiscal_daily', schedule: '7 1 * * *', fn: 'lib_einvoices.daily' },
];
