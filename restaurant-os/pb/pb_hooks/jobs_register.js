/**
 * Register jobs for your AI agent (plain data; lib_agent.js and
 * tools/gen_triggers.mjs read it). One job per kind of work, fired with the
 * record's id by a person's click or, when the owner switched it on, by the
 * event named in `automatic`. Never by a timer. app.guide --topic {job}
 * gives the recipe with the task steps lib_guide.js adds.
 */
module.exports = [
  {
    job: 'briefing_requested',
    first: { op: 'days.get', param: 'day' },
    param: 'day_id',
    collection: 'days',
    record: 'trading day',
    label: 'day',
    outlet: 'outlet',
    cooldown: 30,
    title: 'Write the briefing of a trading day',
    automatic: { key: 'briefing_on_day_close', label: 'When a trading day closes', tip: 'Your AI agent writes a short briefing of the day once it is closed.' },
    deliver: [{ op: 'days.briefing-save', param: 'day' }],
    instruction:
      'Write the briefing of one trading day. days.get --day {day_id}: outlet, day, figures, exceptions. reports.day --outlet {outlet} --day {day}, and again for the same weekday a week before. Three to five plain sentences in the outlet currency: how it went, what stood out, one or two things to do; never invent a figure. A thing to do that changes the restaurant: proposals.create --outlet {outlet} --title "..." --why "..." --items \'[{"op":"items.change","params":{"item":"<id>","price":"39.90"}}]\'. Deliver: days.briefing-save --day {day_id} --text "{the briefing}".',
    recipe: [
      'Write the briefing of one trading day (briefing_requested). The note says what the person wants to know.',
      '1) days.get --day {day_id} answers { id, outlet, outlet_name, day, status, currency, summary: { net_minor, gross_minor, tax_minor, sales, covers, avg_check_minor, modes: [{ mode, count, total_minor }], tenders: [{ name, count, amount_minor }], voids, comps, discounts, refunds: { count, amount_minor } }, exceptions: [...], briefing }.',
      '2) reports.day --outlet {outlet} --day {day} answers { net_minor, checks, covers, avg_check_minor, by_hour: [{ hour, checks, covers, net_minor }], by_channel: [{ mode, checks, covers, net_minor }], top_items: [{ item, name, qty, net_minor }], voids_minor, comps_minor, discounts_minor }. Run it again with --day {the same weekday a week before} to compare (all zeros: no trading that day).',
      '3) Three to five plain sentences in the outlet currency (_minor fields are minor units: 133300 is 1,333.00): how the day went against last week, what stood out, one or two things to do. Never invent a figure.',
      '4) Each thing to do that changes the restaurant is a proposal: proposals.create --outlet {outlet} --title "{the action}" --why "{the reason}" --items \'[{"op":"items.change","params":{"item":"<item id>","price":"39.90"}},{"op":"eighty-six.set","params":{"item":"<item id>"}}]\' (each item: an op you may propose and that op\'s own params; app.guide --topic proposals.create).',
      '5) days.briefing-save --day {day_id} --text "{the briefing}". Home shows it with the proposals.',
    ],
  },
  {
    job: 'exception_review',
    first: { op: 'exceptions.get', param: 'exception' },
    param: 'exception_id',
    collection: 'exceptions',
    record: 'exception',
    label: 'label',
    outlet: 'outlet',
    cooldown: 15,
    title: 'Explain a void, comp, discount, refund or cash difference',
    automatic: { key: 'exception_review_auto', label: 'When a void, comp, refund or discount passes the threshold', tip: 'The threshold is set per outlet in the register settings.' },
    deliver: [{ op: 'exceptions.note', param: 'exception' }],
    instruction:
      'Explain one register exception for the manager. exceptions.get --exception {exception_id}: kind, amount, who, the approver, the reason and the check or sale it names (read them with checks.get or sales.get). exceptions.list --outlet {outlet} --staff {staff} --from {14 days before} --to {day} shows repeats. A short factual note: what happened, normal service or a pattern, what to check. Never accuse anyone. Deliver: exceptions.note --exception {exception_id} --note "{the note}".',
    recipe: [
      'Explain one register exception (exception_review).',
      '1) exceptions.get --exception {exception_id} answers the exception (kind void, comp, discount, refund, no_sale, cash_diff, reopen, missed_clock_out or overtime_risk; amount_minor, staff, approver, reason, day) with the check or sale it names.',
      '2) checks.get --check {id} or sales.get --sale {id} for the detail; exceptions.list --outlet {outlet} --staff {staff} --from {day 14 days before} --to {day} for repeats.',
      '3) A short factual note: what happened in figures, whether it looks like normal service or a pattern worth a word, what to check. Never accuse anyone.',
      '4) exceptions.note --exception {exception_id} --note "{the note}".',
    ],
  },
];
