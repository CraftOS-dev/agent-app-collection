/**
 * app.guide section: Home and the reports. Plain data.
 */
module.exports = {
  title: 'Home and reports: sales, exceptions, tax, Z history, kitchen times',
  rules: [
    'home.today --outlet {id}: what the owner sees first. Today so far (net sales, covers, checks, open checks, average ticket time) beside the same weekday last week up to the same local time, sales by local hour beside the typical day (median of the last four same weekdays), order types, top items, tenders, the latest briefing and its day, and one row per outlet when there are two or more.',
    'reports.day --outlet {id} --day {YYYY-MM-DD}: one trading day in short (net, gross, tax, checks, covers, average check, by hour, by order type, top ten items, voids, comps, discounts). Read it before writing a briefing.',
    'Periods: every report takes --day, or --from and --to, or --period today|yesterday|this_week|last_week|this_month|last_month, in the outlet\'s trading days (a sale after midnight and before the cutoff belongs to the day before). --compare true adds the compare period: a week before for up to seven days, the month before for a month, else the same length just before.',
    'reports.sales --by hour|day|category|item|staff|mode|tender with the filters --hour --weekday --mode --staff --tender --category --item (drill down: a day to its hours, an hour or a category to its items). Hours are local wall hours in trading order.',
    'Words: net is what sales took before tax and tips, after discounts and comps, with the service charge, less refunds before tax; gross is with tax before refunds; item net is a line after discounts and comps before tax. Training sales never count; a sale reversed by a reopen counts once, at its new close.',
    'reports.exceptions (by kind, day, person, reason and the rows with who, the approver and why), reports.tax (by rate with the taxable base, refunds and net), reports.z-history (closed shifts: expected, counted, over and short), reports.kitchen (ticket times by station and hour against the outlet\'s amber and red minutes).',
    'Money is integer minor units of the outlet\'s currency; outlets keep their own currency, so never add figures of outlets with different currencies. reports.export is for people (a data export).',
  ],
  events: [],
};
