/**
 * app.guide section: the register (checks, payments, receipts, cash, days,
 * exceptions). Plain data.
 */
module.exports = {
  title: 'Register: checks, sales, cash and trading days',
  rules: [
    'register.state --outlet {id}: one read with the outlet (currency, tenders, tips, service charge, rounding, tax mode), tax rates per consumption mode, the menu grid, courses, open checks, tables, discount presets and the trading day.',
    'Checks: checks.list --outlet {id} (open by default; --status paid|void|all, --day, --q a number, name or table), checks.get --check {id} or --number 12. A line is held until sent, then fired, ready, served or void; seat 0 is shared; course is a course code.',
    'Phone and chat orders (app.guide --topic phone_order): checks.open --mode takeaway|delivery|counter --name "{guest}" --lines \'[{"item":"<menu item id or exact name>","qty":2,"mods":[{"option":"<option id or exact name>"}],"note":"no onions"}]\' (menu.grid --q lists items with their groups and options). Your check lands as a draft marked as yours; a person checks it, sends it to the kitchen and takes payment. Add or remove lines on your drafts with checks.add-lines and checks.remove-line. An 86\'d item or a missing required choice is refused with the problem: tell the person.',
    'You never pay, send, void, discount, comp, refund, reopen, move cash or open and close registers or days: those are for people (a manager approves the ones over a role\'s limits). Hand a request over with inbox.route.',
    'Money is integer minor units of the outlet\'s currency. Totals: lines after discounts and comps, the service charge, then tax once per rate per check (inclusive or exclusive per outlet); cash rounding applies only to the cash part; tips are outside tax.',
    'Sales: sales.list --outlet {id} --day {day} (newest first; --q a receipt number), sales.get --sale {id or receipt number} with lines, payments, taxes and refunds; sales.verify --outlet {id} checks the gapless numbers and the hash chain. Training sales never count.',
    'Cash: shifts.list --outlet {id} --day {day}, shifts.get --shift {id} (float, moves, X report or the Z once closed: expected, counted, difference).',
    'Days: days.current --outlet {id} (figures so far, what blocks the close), days.get --day {id or YYYY-MM-DD} --outlet {id}, days.list --outlet {id}. When asked (briefing_requested) write the briefing with days.briefing-save.',
    'Exceptions: exceptions.list --outlet {id} --day --kind void|comp|discount|refund|no_sale|cash_diff|reopen --staff, exceptions.get --exception {id}. When asked (exception_review) explain it with exceptions.note. State facts; never accuse anyone.',
    'Settings: register.settings --outlet {id} (exception threshold, auto-fire for your orders, fire by prep time, blind close). Discount presets: discounts.list.',
  ],
  events: [
    'check.opened { check }',
    'check.fired { check, lines } (lines carry station, course, seat, allergens, fire_at for fire by prep time)',
    'check.voided { check, lines, whole }',
    'check.reopened { check, sale }',
    'check.closed { check, sale }',
    'sale.refunded { sale, refund }',
    'register.closed { shift }',
    'day.closed { outlet, day, record }',
  ],
  recipes: {
    phone_order: [
      "A caller wants a takeaway (or delivery) order: open it as a draft check in two calls.",
      "1) menu.grid --mode takeaway --q \"nasi lemak\" answers the matching items with their price at that level and their modifier groups with the options inside: { items: [{ id, name, price_minor, groups: [{ id, name, min, max, options: [{ id, name, price_minor }] }] }] }. Without --q: the whole grid by category (use --fields to keep it short).",
      "2) checks.open --mode takeaway --name \"Mr Tan (017 222 3344)\" --note \"Pick up 12:30\" --lines '[{\"item\":\"<item id or exact name>\",\"qty\":1,\"mods\":[{\"option\":\"<option id or exact name>\"}],\"note\":\"no onions\"}]'. mods: one entry per choice, {\"option\":...} (add \"group\" when two groups have an option of the same name); a required group needs its choice. The answer: { id, number, total_minor, lines_count, notes }.",
      "3) Tell the caller the order number and the total. The check is a draft marked from you: a person checks it, sends it to the kitchen and takes payment (unless the owner turned on auto-fire for your orders). An 86'd item or a missing required choice is refused with the problem: offer another dish.",
      "Add or take off lines later on your draft: checks.add-lines --check {id} --lines '[...]', checks.remove-line --check {id} --line {line id}. Payments, voids and discounts are people only.",
    ],
  },
};
