/**
 * app.guide section: the fiscal layer (signing devices, e-invoices, the
 * month close). Plain data.
 */
module.exports = {
  title: 'Fiscal: signing devices, e-invoices and the month close',
  rules: [
    'fiscal.status --outlet {id}: what the outlet\'s rule pack asks (required, kind such as tse or myinvois, the pack, the reason with sources), the providers that meet it, the connection (TSS and client serials, environment), a certified till alongside, outages and failed signatures. Credentials are sealed: no answer ever carries them.',
    'Where the pack says fiscal.required and nothing meets it, the register opens no check and writes no sale (fiscal_blocked) until a person connects a provider or records that a certified till is used alongside; then receipts say "Not a fiscal receipt".',
    'Germany (fiskaly cloud TSE): each check\'s receipt transaction starts when it opens and is signed at payment; each send of a table check is an order transaction; refunds are negative receipts. A receipt prints the TSE serial, transaction number, start and end, signature counter, signature and the QR code. When the TSE cannot be reached the sale is kept, its receipt shows the failure and the minute job signs it late; fiscal.journal --outlet {id} --state failed lists them. Never claim a sale is signed when it is not.',
    'Malaysia (MyInvois): einvoices.list --outlet {id} --month YYYY-MM: the month\'s consolidated draft (the sales less buyers\' own e-invoices, sales above RM10,000 and, if the outlet says so, delivery orders), due within 7 days of month end; buyers ask for their own from the receipt QR; refunds on a valid e-invoice make refund notes. einvoices.prepare --month builds the draft; einvoices.get --einvoice {id} shows one (buyer ids masked).',
    'People only: connecting a provider and its credentials, the till alongside, disconnecting, tests, retries, submitting and cancelling e-invoices (PIN). Hand a request over with inbox.route --op einvoices.submit --record {id}.',
    'Month close: a person asks you (month_close_review); fiscal.period --period {id} has the facts; you write the checklist with fiscal.period-save. You file nothing.',
  ],
  events: [],
};
