/**
 * Catalog: food safety at a glance (safety.today, the one read of the Today
 * screen, the phone and Home), the country's safety rules, the outlet's
 * safety settings, and the inspector's records with their CSV exports.
 */
const S = (desc, extra) => Object.assign({ type: 'string', desc: desc }, extra || {});
const N = (desc, extra) => Object.assign({ type: 'number', desc: desc }, extra || {});
const OUTLET = S('Outlet id, name or code (default the current one)');
const DAY = (what) => S(what + ' day YYYY-MM-DD');

module.exports = [
  { name: 'safety.today', method: 'GET', fn: 'lib_safety.todayOp', perm: 'safety:view', device: true, effect: 'read', desc: "Today's food safety at an outlet in one read: checklists due with their state (todo, open, late, done, missed), temperature points with the last reading and state (due, late, recheck), certificates expiring, labels printed, the HACCP plan state and counts.", params: { outlet: OUTLET } },
  { name: 'safety.rules', method: 'GET', fn: 'lib_safety.rulesOp', perm: 'safety:view', device: true, effect: 'read', desc: "The food safety rules of the outlet's country (or --country): default temperature limits, date marking, certificate kinds with renewal periods, notes and sources. A limit no source gives is null: never guess one.", params: { outlet: OUTLET, country: S('Country code, e.g. MY (default the outlet country)') } },
  { name: 'safety.settings', method: 'GET', fn: 'lib_safety.settingsOp', perm: 'safety:view', device: true, effect: 'read', desc: 'Food safety settings of an outlet: temperature unit, grace and recheck minutes, minutes before opening when readings start, certificate reminder days, label size.', params: { outlet: OUTLET } },
  {
    name: 'safety.settings-save',
    method: 'POST',
    fn: 'lib_safety.settingsSaveOp',
    perm: 'safety:full',
    agent: 'deny',
    effect: 'write',
    desc: 'Change the food safety settings of an outlet (only the fields given).',
    params: { outlet: OUTLET, unit: S('Temperature unit', { enum: ['c', 'f'] }), grace_min: N('Minutes a reading or check may run over before it turns late'), recheck_min: N('Minutes to recheck after an out of range reading'), before_open_min: N('Minutes before opening when readings start'), remind_days: N('Days before expiry when a certificate reminder goes out'), label_size: S('Label size', { enum: ['50x30', '58'] }) },
  },
  { name: 'safety.records', method: 'GET', fn: 'lib_safety_records.recordsOp', perm: 'safety:view', device: true, effect: 'read', desc: "The inspector's view of a period (default the last 7 days): checklist runs with every answer and who signed, temperature logs with corrective actions, labels, certificates, HACCP plan versions and who did what.", params: { outlet: OUTLET, from: DAY('From'), to: DAY('To') } },
  { name: 'safety.export', method: 'GET', fn: 'lib_safety_records.exportOp', perm: 'safety:full', agent: 'deny', effect: 'read', desc: 'Download the food safety records of a period as CSV: runs, temps, labels or activity.', params: { outlet: OUTLET, what: S('What to export', { required: true, enum: ['runs', 'temps', 'labels', 'activity'] }), from: DAY('From'), to: DAY('To') } },
];
