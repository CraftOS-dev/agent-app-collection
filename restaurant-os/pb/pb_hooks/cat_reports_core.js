/**
 * Catalog: Home (one read) and the reports (sales, exceptions, tax, Z
 * history, kitchen ticket times, CSV export). Reads only; your AI agent may
 * read every report; the CSV export is a data export (people only).
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
const B = (desc, extra) => Object.assign({ type: 'boolean', desc: desc }, extra || {});

const OUTLET = S('Outlet id, name or code (default the current one)');
const PERIOD = {
  outlet: OUTLET,
  period: S('today, yesterday, this_week, last_week, this_month or last_month (default today)', { enum: ['today', 'yesterday', 'this_week', 'last_week', 'this_month', 'last_month', 'custom'] }),
  day: S('One trading day YYYY-MM-DD'),
  from: S('First trading day YYYY-MM-DD'),
  to: S('Last trading day YYYY-MM-DD'),
  compare: B('Also the compare period (a week before for up to 7 days, the month before for a month)'),
  week_start: N('First day of the week, 0 Sunday to 6 (default 1)'),
};
const SALES_FILTERS = {
  hour: N('Only sales closed in this local hour (0 to 23)'),
  weekday: N('Only this weekday of the trading day, 0 Sunday to 6'),
  mode: S('Only this order type', { enum: ['dine_in', 'takeaway', 'delivery', 'counter', 'tab', 'online', 'qr'] }),
  staff: S('Only this server (staff id)'),
  tender: S('Only sales paid (in part) with this tender code'),
  category: S('Only lines of this menu category id'),
  item: S('Only lines of this menu item id'),
};
const READ = 'reports:view';
const MONEY_READ = 'reports:view|money:view';

module.exports = [
  {
    name: 'home.today',
    method: 'GET',
    fn: 'lib_reports_home.today',
    perm: READ,
    agent: 'allow',
    effect: 'read',
    desc: 'Home in one read: today so far against the same weekday last week up to now (net sales, covers, open checks, average ticket time), sales by hour against the typical day, order types, top items, tenders, the latest briefing and, with two or more outlets, one row per outlet. Net sales (now.net_minor) are after refunds; hours, order types and tenders are sales before refunds.',
    params: { outlet: OUTLET },
  },
  {
    name: 'reports.day',
    method: 'GET',
    fn: 'lib_reports.dayOp',
    perm: MONEY_READ,
    agent: 'allow',
    effect: 'read',
    desc: 'One trading day in short: net, gross, tax, checks, covers, average check, sales by hour, by order type, top ten items, voids, comps and discounts.',
    params: { outlet: OUTLET, day: S('Trading day YYYY-MM-DD (default today)') },
  },
  {
    name: 'reports.sales',
    method: 'GET',
    fn: 'lib_reports_ops.salesOp',
    perm: READ,
    agent: 'allow',
    effect: 'read',
    desc: 'Sales over trading days by hour, day, category, item, staff, mode or tender, with totals, an optional compare period and drill-down filters.',
    params: Object.assign({}, PERIOD, { by: S('hour, day, category, item, staff, mode or tender (default hour)', { enum: ['hour', 'day', 'category', 'item', 'staff', 'mode', 'tender'] }) }, SALES_FILTERS),
  },
  {
    name: 'reports.exceptions',
    method: 'GET',
    fn: 'lib_reports_ops.exceptionsOp',
    perm: MONEY_READ,
    agent: 'allow',
    effect: 'read',
    desc: 'Voids, comps, discounts, refunds, no sales, cash differences and reopens over trading days: totals by kind, by day, by person and by reason, and the rows with who, the approver and why.',
    params: Object.assign({}, PERIOD, {
      kind: S('void, comp, discount, refund, no_sale, cash_diff or reopen', { enum: ['void', 'comp', 'discount', 'refund', 'no_sale', 'cash_diff', 'reopen'] }),
      staff: S('Only this person (staff id)'),
      reason: S('Only this reason'),
      over: B('Only those at or over the threshold'),
      limit: N('Rows (default 300)'),
    }),
  },
  {
    name: 'reports.tax',
    method: 'GET',
    fn: 'lib_reports_ops.taxOp',
    perm: MONEY_READ,
    agent: 'allow',
    effect: 'read',
    desc: 'Tax by rate over trading days (taxable base and tax from the sales), the tax of refunds and the net, by day.',
    params: PERIOD,
  },
  {
    name: 'reports.z-history',
    method: 'GET',
    fn: 'lib_reports_ops.zOp',
    perm: MONEY_READ,
    agent: 'allow',
    effect: 'read',
    desc: 'Closed register shifts (Z reports) over trading days: float, expected, counted and the difference, with totals over and short.',
    params: PERIOD,
  },
  {
    name: 'reports.kitchen',
    method: 'GET',
    fn: 'lib_reports_ops.kitchenOp',
    perm: 'reports:view|kitchen:full',
    agent: 'allow',
    effect: 'read',
    desc: 'Kitchen ticket times (fire to bump) over trading days: average, median, 90th percentile and longest by station, tickets over the amber and red times, and by local hour.',
    params: Object.assign({}, PERIOD, { station: S('Only this station id') }),
  },
  {
    name: 'reports.export',
    method: 'GET',
    fn: 'lib_reports_ops.exportOp',
    perm: READ,
    agent: 'deny',
    effect: 'read',
    desc: 'One report as CSV with the same params: { csv, filename }.',
    params: Object.assign({ report: S('sales, exceptions, tax, z-history or kitchen', { required: true, enum: ['sales', 'exceptions', 'tax', 'z-history', 'kitchen'] }) }, PERIOD, SALES_FILTERS, {
      by: S('Sales: hour, day, category, item, staff, mode or tender'),
      kind: S('Exceptions: the kind'),
      reason: S('Exceptions: the reason'),
      over: B('Exceptions: only those over the threshold'),
      station: S('Kitchen: the station id'),
    }),
  },
];
