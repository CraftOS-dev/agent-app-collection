/**
 * Catalog: the time clock (a time clock device with a PIN, or a phone) and
 * timesheets with the payroll export.
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
const B = (desc, extra) => Object.assign({ type: 'boolean', desc: desc }, extra || {});
const OUTLET = S('Outlet id, name or code');
const FROM = S('First day YYYY-MM-DD (default the last full week)');
const TO = S('Last day (default a week after from)');

module.exports = [
  {
    name: 'clock.state',
    method: 'GET',
    fn: 'lib_team_clock.stateOp',
    perm: 'signed',
    device: true,
    effect: 'read',
    desc: 'Where you stand on the clock: in, on a break or out, the one action that fits, the shift of today, your next shifts, the hours of this week and notices.',
    params: { outlet: OUTLET },
  },
  {
    name: 'clock.punch',
    method: 'POST',
    fn: 'lib_team_clock.punchOp',
    perm: 'signed',
    device: true,
    agent: 'deny',
    effect: 'write',
    desc: 'Clock in, start or end a break, clock out (yourself). From a phone, a location outside the geofence is flagged, never refused.',
    params: {
      outlet: OUTLET,
      kind: S('in, out, break_start or break_end', { required: true, enum: ['in', 'out', 'break_start', 'break_end'] }),
      lat: N('Latitude (phone)'),
      lng: N('Longitude (phone)'),
      accuracy: N('Accuracy in metres (phone)'),
      tips: S('Cash tips declared at clock-out, e.g. 25.00'),
    },
  },
  { name: 'clock.board', method: 'GET', fn: 'lib_team_clock.boardOp', perm: 'team:view', effect: 'read', desc: 'Who is on the clock now (since, also local), the managers on duty, who is late for a shift, who starts in the next two hours (soon) and later today (later).', params: { outlet: OUTLET } },
  {
    name: 'clock.punches',
    method: 'GET',
    fn: 'lib_team_clock.punchesOp',
    perm: 'signed',
    device: true,
    effect: 'read',
    desc: 'Punches and worked minutes of a person by day (yours, or anyone with Team view).',
    params: { outlet: OUTLET, staff: S('Staff id'), from: S('First day'), to: S('Last day (default today)') },
  },
  {
    name: 'clock.edit',
    method: 'POST',
    fn: 'lib_team_clock.editOp',
    perm: 'team:edit',
    agent: 'deny',
    effect: 'write',
    desc: 'Add, move or delete a punch with a reason (the original time is kept): punch and at, or punch and delete, or staff, kind and at for a new one.',
    params: {
      outlet: OUTLET,
      punch: S('Punch id'),
      staff: S('Staff id (new punch)'),
      kind: S('in, out, break_start or break_end (new punch)', { enum: ['in', 'out', 'break_start', 'break_end'] }),
      at: S("Local time 'YYYY-MM-DD HH:MM' at the outlet"),
      delete: B('Delete the punch'),
      reason: S('Why', { required: true }),
    },
  },
  {
    name: 'timesheets.period',
    method: 'GET',
    fn: 'lib_agent_views.timesheetsPeriod',
    perm: 'team:view',
    effect: 'read',
    desc: 'Timesheets of everyone for a period, exceptions first: worked against scheduled, regular, overtime by rule and holiday time, breaks, tips, status. Your AI agent gets a summary (counts, totals, exceptions by code, what holds approval back, one row per person); --staff or --detail for the days.',
    params: { outlet: OUTLET, from: FROM, to: TO, staff: S('Only this person (staff id or name), day by day with each exception'), detail: B('true: every sheet day by day (your AI agent gets a summary without it)') },
  },
  { name: 'timesheets.get', method: 'GET', fn: 'lib_team_sheets.getOp', perm: 'signed', device: true, effect: 'read', desc: 'The timesheet of one person with every punch (yours, or anyone with Team view).', params: { outlet: OUTLET, staff: S('Staff id'), from: FROM, to: TO } },
  {
    name: 'timesheets.approve',
    method: 'POST',
    fn: 'lib_team_sheets.approveOp',
    perm: 'team:edit',
    agent: 'deny',
    effect: 'write',
    desc: 'Approve timesheets of a period: one person, a list, or all; a missed clock-out must be fixed first.',
    params: { outlet: OUTLET, from: FROM, to: TO, staff: S('Staff id'), staff_list: S('JSON list of staff ids, e.g. ["<staff id>","<staff id>"]'), all: B('Every open sheet') },
  },
  { name: 'timesheets.reopen', method: 'POST', fn: 'lib_team_sheets.reopenOp', perm: 'team:edit', agent: 'deny', effect: 'write', desc: 'Put an approved timesheet back to open (not once exported).', params: { outlet: OUTLET, from: FROM, to: TO, staff: S('Staff id', { required: true }) } },
  {
    name: 'timesheets.export',
    method: 'POST',
    fn: 'lib_team_sheets.exportOp',
    perm: 'team:edit',
    agent: 'deny',
    effect: 'write',
    desc: 'The payroll CSV of the approved timesheets of a period: hours by type per person (regular, each overtime rate, holiday), breaks, tips. They become exported.',
    params: { outlet: OUTLET, from: FROM, to: TO },
  },
];
