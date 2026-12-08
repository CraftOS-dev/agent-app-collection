/**
 * Catalog: temperature points and their logs. Logs are written once by
 * people (a reading out of range needs a corrective action) and take
 * annotations only; your AI agent may set up points, never log or edit.
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
const B = (desc) => ({ type: 'boolean', desc: desc });
const OUTLET = S('Outlet id, name or code (default the current one)');
const POINT = S('Temperature point id', { required: true });

module.exports = [
  { name: 'temps.points', method: 'GET', fn: 'lib_safety_temps.pointsOp', perm: 'safety:view', device: true, effect: 'read', desc: "Temperature points of an outlet with limits, the last reading today and state (ok, idle, due, late, recheck), the preset corrective actions and the country's default limits (null when no source gives one).", params: { outlet: OUTLET, all: B('Include archived points') } },
  {
    name: 'temps.point-save',
    method: 'POST',
    fn: 'lib_safety_temps.pointSaveOp',
    perm: 'safety:full',
    agent: 'allow',
    effect: 'write',
    undo: 'lib_safety_undo.restore',
    desc: "Add a temperature point or change one. Limits default to the country's when a source gives them; otherwise give max (cold) or min (hot holding). every_min is how often a reading is due in opening hours (0: only in checklists).",
    params: { point: S('Point id (to change one)'), outlet: OUTLET, name: S('Name, e.g. Walk-in fridge'), kind: S('Kind', { enum: ['fridge', 'freezer', 'hot_hold', 'cooling', 'delivery', 'other'] }), min: N('Lowest safe reading (empty for none)', { nullable: true }), max: N('Highest safe reading (empty for none)', { nullable: true }), unit: S('Unit', { enum: ['c', 'f'] }), every_min: N('Minutes between readings'), note: S('Note'), active: B('Active') },
  },
  { name: 'temps.point-archive', method: 'POST', fn: 'lib_safety_temps.pointArchiveOp', perm: 'safety:full', agent: 'deny', effect: 'write', desc: 'Archive a temperature point (its logs stay), or bring it back with restore.', params: { point: POINT, restore: B('Bring it back') } },
  { name: 'temps.log', method: 'POST', fn: 'lib_safety_temps.logOp', perm: 'safety:edit', device: true, agent: 'deny', effect: 'write', desc: "Log a reading of a point in its unit. Out of range answers 409 action_needed until a corrective action is given; managers are told. A log is never edited.", params: { point: POINT, value: N('The reading', { required: true }), action_code: S('A preset corrective action (temps.points lists them)'), action: S('The corrective action in words') } },
  { name: 'temps.annotate', method: 'POST', fn: 'lib_safety_temps.annotateOp', perm: 'safety:edit', device: true, agent: 'deny', effect: 'write', desc: 'Add an annotation to a temperature log (the reading itself never changes).', params: { log: S('Log id', { required: true }), text: S('The annotation', { required: true }) } },
  { name: 'temps.logs', method: 'GET', fn: 'lib_safety_temps.logsOp', perm: 'safety:view', device: true, effect: 'read', desc: 'Temperature logs of a period (default the last 7 days), oldest first, for one point or all, with the points and their limits.', params: { outlet: OUTLET, point: S('Point id'), from: S('From day YYYY-MM-DD'), to: S('To day YYYY-MM-DD'), out_only: B('Only readings out of range') } },
];
