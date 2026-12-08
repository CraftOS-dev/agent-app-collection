/**
 * Fiscal jobs for your AI agent (plain data; lib_agent.js and
 * tools/gen_triggers.mjs read it; BUILD_SPEC 9). One job: the month close
 * review, fired by a person's "Review month close" (fiscal.period-ask) with
 * the month's record (fiscal_periods), once per month: never by a timer.
 * Your AI agent reads and writes a checklist (fiscal.period-save); it files,
 * submits and approves nothing (those are people only).
 */
module.exports = [
  {
    job: 'month_close_review',
    first: { op: 'fiscal.period', param: 'period' },
    param: 'period_id',
    collection: 'fiscal_periods',
    record: 'month close',
    label: 'month',
    outlet: 'outlet',
    cooldown: 30,
    title: 'Review a month close',
    automatic: null,
    deliver: [{ op: 'fiscal.period-save', param: 'period' }],
    summary: 'lib_fiscal_ops.periodResult',
    instruction:
      'Review the month close {period_id}. fiscal.period --period {period_id}: sales, open days, exceptions, signatures, e-invoices. Check tips.runs, timesheets.period, counts.list, variance.report and einvoices.list --month for that month. Deliver one line per check: fiscal.period-save --period {period_id} --items \'[{"area":"consolidation","state":"todo","text":"..."}]\' --summary "...". You file, submit and approve nothing.',
    recipe: [
      'Review one month close (month_close_review; period_id is the month\'s record). Nothing is filed: you write a checklist a person works through.',
      '1) fiscal.period --period {period_id} answers { month, facts: { from, to, sales: { count, total_minor, refunded_minor, tips_minor }, days: { traded, open: [days not closed] }, exceptions: [{ kind, count, amount_minor }], provider, external, tse: { signed, unsigned, outages }, einvoices: { consolidated, receipts_to_consolidate, payable_minor, due, cutoff, drafts, invalid, submitted_waiting, refund_notes_draft, cancel_offers, requests } }, checklist, status }.',
      '2) E-invoices (when facts.einvoices): einvoices.list --outlet {outlet} --month {month}: the consolidated draft (receipts, totals, left out) and its due day, drafts, invalid ones, refund notes waiting.',
      '3) Tips and payroll: tips.runs --outlet {outlet} (draft runs of the month not approved), timesheets.period --outlet {outlet} --from {from} --to {to} answers { counts, totals, exceptions_by_code, approval_blockers, people: [{ staff, name, status, paid_min, exceptions }] }; --staff <id> for one person day by day.',
      '4) Stock: counts.list --outlet {outlet} (a closing count for the month posted?), variance.report --outlet {outlet} --from_count {opening count} --to_count {closing count} answers { totals, categories, top: the 10 items with the largest absolute variance, rest }.',
      '5) Cash: exceptions.list --outlet {outlet} --kind cash_diff --from {from} --to {to}.',
      '6) fiscal.period-save --period {period_id} --items \'[{"area":"consolidation|einvoices|fiscal|tips|payroll|counts|variance|cash|days|other","state":"done|todo|attention","text":"one line with the figure and the day, e.g. Submit the consolidated e-invoice of 2026-10 (412 receipts, RM 48,210.00) by 2026-11-07"}]\' --summary "{two or three sentences}". Facts only; amounts in the outlet currency (_minor fields are minor units).',
      'You never submit or cancel e-invoices, approve tips or timesheets, export payroll, post counts or close days: say what a person should do.',
    ],
  },
];
