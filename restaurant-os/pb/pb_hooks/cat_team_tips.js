/**
 * Catalog: tip pools and runs with the arithmetic, and the labour
 * settings and figures.
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
const B = (desc, extra) => Object.assign({ type: 'boolean', desc: desc }, extra || {});
const OUTLET = S('Outlet id, name or code');
const READ = 'team:view|reports:view';

module.exports = [
  { name: 'tips.pools', method: 'GET', fn: 'lib_team_tips.poolsOp', perm: 'team:view', effect: 'read', desc: 'Tip pools of the outlet: method, roles with percent or points, sources.', params: { outlet: OUTLET } },
  {
    name: 'tips.pool-save',
    method: 'POST',
    fn: 'lib_team_tips.poolSaveOp',
    perm: 'team:edit',
    agent: 'propose',
    kind: 'team',
    effect: 'write',
    desc: 'Add or change a pool. roles: [{"role":"bartender","pct":80}] (percent) or points; sources: {"card_tips":true,"cash_tips":true,"declared_cash":true,"service_bp":0}.',
    params: { outlet: OUTLET, pool: S('Pool id (empty: a new pool)'), name: S('Name'), method: S('hours, points or percent', { enum: ['hours', 'points', 'percent'] }), roles: S('JSON list, e.g. [{"role":"bartender","pct":80},{"role":"barback","pct":20}] (pct for percent, points for points, role alone for hours)'), sources: S('JSON, e.g. {"card_tips":true,"cash_tips":true,"declared_cash":true,"service_bp":0}'), active: B('On or off') },
  },
  {
    name: 'tips.preview',
    method: 'GET',
    fn: 'lib_team_tips.previewOp',
    perm: 'team:view',
    effect: 'read',
    desc: 'The arithmetic of a run without keeping it: sources, roles present and absent, each share with its math.',
    params: { pool: S('Pool id or name', { required: true }), from: S('First day (default yesterday)'), to: S('Last day (default from)'), amount: S('An amount to add, e.g. the tip jar 100.00', { money: true }) },
  },
  {
    name: 'tips.run',
    method: 'POST',
    fn: 'lib_team_tips.runOp',
    perm: 'team:edit',
    effect: 'write',
    desc: 'Calculate and keep a draft run of a pool for a period (a manager approves it).',
    params: { pool: S('Pool id or name', { required: true }), from: S('First day (default yesterday)'), to: S('Last day (default from)'), amount: S('An amount to add', { money: true }) },
  },
  { name: 'tips.runs', method: 'GET', fn: 'lib_team_tips.runsOp', perm: 'team:view', effect: 'read', desc: 'Tip runs of the outlet, newest first.', params: { outlet: OUTLET, limit: N('Rows (default 40)') } },
  { name: 'tips.get', method: 'GET', fn: 'lib_team_tips.getOp', perm: 'team:view', effect: 'read', desc: 'One tip run with every share and its math.', params: { run: S('Run id', { required: true }) } },
  { name: 'tips.approve', method: 'POST', fn: 'lib_team_tips.approveOp', perm: 'team:edit', agent: 'deny', effect: 'write', desc: 'Approve a draft run; its shares go to timesheets and the payroll export.', params: { run: S('Run id', { required: true }) } },
  { name: 'tips.discard', method: 'POST', fn: 'lib_team_tips.discardOp', perm: 'team:edit', effect: 'write', destructive: true, desc: 'Delete a draft run (your AI agent: only its own).', params: { run: S('Run id', { required: true }) } },
  { name: 'tips.export', method: 'POST', fn: 'lib_team_tips.exportOp', perm: 'team:edit', agent: 'deny', effect: 'write', desc: 'The CSV of an approved run (it becomes exported). Tips are calculated and exported here, never paid out.', params: { run: S('Run id', { required: true }) } },
  {
    name: 'labour.settings',
    method: 'GET',
    fn: 'lib_agent_views.labourSettings',
    perm: 'team:view',
    effect: 'read',
    desc: 'Labour settings: the country pack (verified or not, sources), jurisdictions, owner overrides, the rules in force, week start, target, time clock geofence, blocking rules.',
    params: { outlet: OUTLET },
  },
  {
    name: 'labour.save',
    method: 'POST',
    fn: 'lib_team_labour.saveOp',
    perm: 'team:edit',
    agent: 'deny',
    effect: 'write',
    desc: 'Save labour settings: region, rules overrides (reset: keys back to the pack), week_start, targets {kind,value,band}, clock {lat,lng,radius_m,missed_after_min}, blocking codes.',
    params: {
      outlet: OUTLET,
      country: S('Two-letter country of the pack'),
      region: S('Jurisdiction code, e.g. US-NYC (empty: the country)'),
      rules: S('JSON object of rule overrides by rule key (normal_day_min, max_day_min, max_span_min, max_week_min, ot: [{when: daily_over|weekly_over, threshold_min, multiplier}], holiday, min_rest_min, breaks: [{after_min, break_min, paid, premium_hours}], notice_days, notice_pay, minor), e.g. {"max_week_min":2700,"min_rest_min":600}'),
      reset: S('JSON list of rule keys back to the pack, e.g. ["max_week_min"]'),
      week_start: N('0 Sunday to 6 Saturday'),
      targets: S('JSON {kind: pct|splh, value (basis points of sales for pct, minor units an hour for splh), band}, e.g. {"kind":"pct","value":2800,"band":300}'),
      clock: S('JSON {lat, lng, radius_m, missed_after_min, open_hours} (lat and lng null: no geofence), e.g. {"lat":3.1319,"lng":101.6714,"radius_m":60}'),
      blocking: S('JSON list of warning codes that block publishing: overtime, max_week, long_day, clopening, break, notice, minor, unavailable, time_off, time_off_pending, overlap, e.g. ["minor","overlap"]'),
    },
  },
  { name: 'labour.today', method: 'GET', fn: 'lib_team_labour.todayOp', perm: READ, effect: 'read', desc: 'Today: scheduled and worked hours, who is on and late, sales, labour cost and percent or SPLH against the target band.', params: { outlet: OUTLET } },
  { name: 'labour.cost', method: 'GET', fn: 'lib_team_labour.costOp', perm: READ, effect: 'read', desc: 'Scheduled and worked labour cost and hours of a range.', params: { outlet: OUTLET, from: S('First day'), to: S('Last day (default today)') } },
  {
    name: 'labour.report',
    method: 'GET',
    fn: 'lib_team_labour.reportOp',
    perm: READ,
    effect: 'read',
    desc: 'By day: sales, scheduled and worked hours, labour cost and percent, SPLH, overtime; totals and hours by role.',
    params: { outlet: OUTLET, from: S('First day (default 13 days before to)'), to: S('Last day (default today)'), period: S('today, yesterday, this_week, last_week or this_month (without from)', { enum: ['today', 'yesterday', 'this_week', 'last_week', 'this_month'] }), week_start: N('0 Sunday to 6 Saturday (for the week presets)'), compare: B('Also the period before') },
  },
  { name: 'labour.export', method: 'GET', fn: 'lib_team_labour.exportOp', perm: READ, agent: 'deny', effect: 'read', desc: 'The labour report as CSV.', params: { outlet: OUTLET, from: S('First day'), to: S('Last day'), period: S('A preset, as labour.report'), week_start: N('0 Sunday to 6 Saturday') } },
];
