/// <reference path="../pb_data/types.d.ts" />
/**
 * Temperature points (a fridge, a freezer, a hot hold, cooling, deliveries)
 * and their logs.
 *
 * A point has limits in its own unit: `bounds` says which apply (max for
 * cold kinds, min for hot holding, both for a custom point). A new point
 * starts from the outlet country's limits (data/safety_rules.js) when a
 * source gives them, and empty otherwise. `every_min` is how often a reading
 * is due during opening hours (0: only through a checklist).
 *
 * A log is written once and never edited: a reading out of range is refused
 * (409 action_needed, with the preset actions) until it carries a corrective
 * action; afterwards a log takes annotations only. Managers are told about
 * every out of range reading (plain code, no agent).
 */

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}
function S() {
  return L('lib_safety');
}

/** Preset corrective actions, by the kind of point (the words kept on the log; the screens translate the code). */
const ACTIONS = {
  cold: { moved: 'Moved the food to another unit', adjusted: 'Adjusted the thermostat, rechecking', door: 'Door was left open, closed it', defrost: 'Defrost cycle, rechecking', discarded: 'Threw the food away', engineer: 'Called an engineer', other: '' },
  hot: { reheated: 'Reheated to a safe temperature', adjusted: 'Turned the heat up, rechecking', discarded: 'Threw the food away', other: '' },
  delivery: { rejected: 'Rejected the delivery', moved: 'Moved straight into cold storage', discarded: 'Threw the food away', other: '' },
};

function actionsFor(kind) {
  return kind === 'hot_hold' ? ACTIONS.hot : kind === 'delivery' ? ACTIONS.delivery : ACTIONS.cold;
}

function pointRef(ctx, id) {
  const util = u();
  const rec = util.byId(ctx.app, 'temp_points', String(id || ''));
  if (rec === null) throw util.fail(404, 'No such temperature point. See temps.points.', 'not_found', { param: 'point' });
  S().seeOutlet(ctx, rec.getString('outlet'));
  return rec;
}

function pointOf(rec) {
  const b = rec.getString('bounds');
  return { id: rec.id, outlet: rec.getString('outlet'), name: rec.getString('name'), kind: rec.getString('kind'), min: b === 'max' ? null : rec.getFloat('min'), max: b === 'min' ? null : rec.getFloat('max'), bounds: b, unit: rec.getString('unit'), every_min: rec.getInt('every_min'), active: rec.getBool('active'), sort: rec.getInt('sort'), note: rec.getString('note') };
}

/* --------------------------------------------------------------- points */

/** temps.points: the outlet's points with their state today, the preset actions and the country's default limits. */
function pointsOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const o = S().outletOf(ctx, p);
  const settings = S().settingsOf(app, o.id);
  const clk = S().clock(app, o.id);
  const rl = S().rules(app, o.id);
  const defaults = {};
  for (const k of S().KINDS) defaults[k] = { c: S().defaultLimits(rl, k, 'c'), f: S().defaultLimits(rl, k, 'f') };
  return {
    outlet: o.id,
    day: clk.day,
    unit: settings.unit,
    points: S().pointsState(app, o, clk, settings, { all: util.bool(p, 'all', false) }),
    actions: { cold: Object.keys(ACTIONS.cold), hot: Object.keys(ACTIONS.hot), delivery: Object.keys(ACTIONS.delivery) },
    defaults: defaults,
    sources: rl.sources,
  };
}

function numOrNull(p, name) {
  const util = u();
  if (!util.has(p, name) || util.scalar(p[name]) === '') return null;
  return util.num(p, name, { min: -100, max: 400 });
}

/** temps.point-save: a new point (limits default from the country rules) or a change. */
function pointSaveOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const id = util.str(p, 'point', '');
  const rec = id !== '' ? pointRef(ctx, id) : null;
  const o = rec !== null ? util.byId(app, 'outlets', rec.getString('outlet')) : S().outletOf(ctx, p);
  const before = rec !== null ? pointOf(rec) : null;
  const r = rec !== null ? rec : util.newRecord(app, 'temp_points');
  if (rec === null) {
    r.set('outlet', o.id);
    r.set('active', true);
    r.set('sort', util.count(app, 'SELECT COUNT(*) AS n FROM temp_points WHERE outlet = {:o}', { o: o.id }) + 1);
  }
  const name = util.text(p, 'name', 80, undefined);
  if (name !== undefined) r.set('name', util.squash(name));
  if (r.getString('name') === '') throw util.fail(400, 'name is required, e.g. --name "Walk-in fridge"', 'missing_param', { param: 'name' });
  const kind = util.oneOf(p, 'kind', S().KINDS, '');
  if (kind !== '') r.set('kind', kind);
  else if (rec === null) throw util.fail(400, 'kind is one of ' + S().KINDS.join(', '), 'missing_param', { param: 'kind' });
  const unit = util.oneOf(p, 'unit', ['c', 'f'], '');
  if (unit !== '') r.set('unit', unit);
  else if (rec === null) r.set('unit', S().settingsOf(app, o.id).unit);
  const every = util.int(p, 'every_min', null, 0, 10080);
  if (every !== null) r.set('every_min', every);
  else if (rec === null) r.set('every_min', ['fridge', 'freezer', 'hot_hold'].indexOf(r.getString('kind')) >= 0 ? 240 : 0);
  const note = util.text(p, 'note', 500, undefined);
  if (note !== undefined) r.set('note', note);
  // Limits: the params given (null clears one: a nullable param), else the current ones, else the country's defaults.
  const gotMin = p.min !== undefined;
  const gotMax = p.max !== undefined;
  let min = gotMin ? numOrNull(p, 'min') : before !== null ? before.min : null;
  let max = gotMax ? numOrNull(p, 'max') : before !== null ? before.max : null;
  if (rec === null && !gotMin && !gotMax) {
    const d = S().defaultLimits(S().rules(app, o.id), r.getString('kind'), r.getString('unit'));
    min = d.min;
    max = d.max;
  }
  if (before !== null && kind !== '' && kind !== before.kind && !gotMin && !gotMax) {
    const d = S().defaultLimits(S().rules(app, o.id), kind, r.getString('unit'));
    min = d.min;
    max = d.max;
  }
  if (min === null && max === null) throw util.fail(400, 'Give the safe limit: --max for a fridge, freezer or delivery, --min for hot holding (no verified limit is known for this country).', 'limits_needed', { kind: r.getString('kind') });
  if (min !== null && max !== null && min > max) throw util.fail(400, 'min is above max.', 'invalid_param', { param: 'min' });
  r.set('min', min === null ? 0 : min);
  r.set('max', max === null ? 0 : max);
  r.set('bounds', min !== null && max !== null ? 'both' : min !== null ? 'min' : 'max');
  if (util.has(p, 'active')) r.set('active', util.bool(p, 'active', true));
  app.save(r);
  S().ensureRow(app, o.id);
  const after = pointOf(r);
  ctx.auditInfo = { collection: 'temp_points', record: r.id, summary: (rec === null ? 'Added the temperature point ' : 'Changed the temperature point ') + after.name, before: before, after: after, outlet: o.id };
  return Object.assign(after, { undo: rec === null ? { collection: 'temp_points', id: r.id, created: true } : { collection: 'temp_points', id: r.id, before: { name: before.name, kind: before.kind, min: before.min === null ? 0 : before.min, max: before.max === null ? 0 : before.max, bounds: before.bounds, unit: before.unit, every_min: before.every_min, note: before.note, active: before.active } } });
}

function pointArchiveOp(ctx, p) {
  const util = u();
  const rec = pointRef(ctx, util.req(p, 'point'));
  const back = util.bool(p, 'restore', false);
  rec.set('active', back);
  ctx.app.save(rec);
  ctx.auditInfo = { collection: 'temp_points', record: rec.id, summary: (back ? 'Brought back the temperature point ' : 'Archived the temperature point ') + rec.getString('name'), before: { active: !back }, after: { active: back }, outlet: rec.getString('outlet') };
  return pointOf(rec);
}

/* ----------------------------------------------------------------- logs */

/**
 * Write one reading of a point (also used by a checklist's temperature item).
 * Refuses an out of range value without a corrective action (409 action_needed).
 */
function writeLog(ctx, pt, value, p, opts) {
  const util = u();
  const app = ctx.app;
  const point = pointOf(pt);
  if (!point.active) throw util.fail(409, point.name + ' is archived.', 'archived');
  const ok = S().inRange(point, value);
  let action = '';
  let code = '';
  if (!ok) {
    const presets = actionsFor(point.kind);
    code = util.str(p, 'action_code', '');
    const text = util.text(p, 'action', 500, '');
    if (code !== '' && presets[code] === undefined) throw util.fail(400, 'action_code is one of ' + Object.keys(presets).join(', '), 'invalid_param', { param: 'action_code' });
    action = text !== '' ? util.squash(text) : code !== '' ? presets[code] : '';
    if (action === '') {
      const lim = [point.min !== null ? 'min ' + point.min : '', point.max !== null ? 'max ' + point.max : ''].filter((x) => x !== '').join(', ');
      throw util.fail(409, point.name + ' reads ' + value + ' °' + point.unit.toUpperCase() + ', outside its limits (' + lim + '): say what was done about it (action_code or action).', 'action_needed', { point: point.id, value: value, min: point.min, max: point.max, unit: point.unit, actions: Object.keys(presets) });
    }
  }
  const me = S().who(ctx);
  const clk = S().clock(app, point.outlet);
  const prev = util.one(app, 'SELECT id, ok FROM temp_logs WHERE point = {:p} AND day = {:d} ORDER BY at DESC LIMIT 1', { id: '', ok: false }, { p: point.id, d: clk.day });
  const r = util.newRecord(app, 'temp_logs');
  r.set('point', point.id);
  r.set('outlet', point.outlet);
  r.set('value', value);
  r.set('unit', point.unit);
  r.set('ok', ok);
  r.set('action', action);
  r.set('action_code', code);
  r.set('staff', me.name);
  r.set('staff_id', me.id);
  r.set('by_kind', me.kind);
  r.set('at', S().iso(clk.ms));
  r.set('day', clk.day);
  r.set('run', (opts && opts.run) || '');
  r.set('recheck', prev !== null && !prev.ok ? prev.id : '');
  r.set('annotations', []);
  app.save(r);
  if (!ok) {
    try {
      L('lib_notify').toAdmins(app, { kind: 'safety_temp', title: point.name + ' out of range: ' + value + ' °' + point.unit.toUpperCase(), body: action + ' (' + me.name + ')', link: '#/safety/temps?point=' + point.id, ref: 'temp:' + r.id });
    } catch (err) {
      console.error('[ro] safety notice failed:', err);
    }
  }
  const view = S().logView({ id: r.id, point: point.id, value: value, unit: point.unit, ok: ok, action: action, action_code: code, staff: me.name, at: r.getString('at'), day: clk.day, run: r.getString('run'), annotations: '[]' });
  return { log: view, point: point };
}

/** temps.log: a reading of a point; out of range needs a corrective action. */
function logOp(ctx, p) {
  const util = u();
  const pt = pointRef(ctx, util.req(p, 'point'));
  const v = util.num(p, 'value', { min: -100, max: 400 });
  if (v === null) throw util.fail(400, 'value is the reading, e.g. --value 3.5', 'missing_param', { param: 'value' });
  const res = writeLog(ctx, pt, v, p, {});
  ctx.auditInfo = { collection: 'temp_logs', record: res.log.id, summary: res.point.name + ': ' + v + ' °' + res.point.unit.toUpperCase() + (res.log.ok ? '' : ' out of range, ' + res.log.action), outlet: res.point.outlet };
  return res.log;
}

/** temps.annotate: a note added to a log (values are never edited). */
function annotateOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const rec = util.byId(app, 'temp_logs', util.req(p, 'log'));
  if (rec === null) throw util.fail(404, 'No such temperature log.', 'not_found', { param: 'log' });
  S().seeOutlet(ctx, rec.getString('outlet'));
  const text = util.squash(util.text(p, 'text', 1000, ''));
  if (text === '') throw util.fail(400, 'text is the annotation.', 'missing_param', { param: 'text' });
  const me = S().who(ctx);
  const notes = util.jsonOf(rec, 'annotations', []) || [];
  notes.push({ text: text, by: me.name, by_kind: me.kind, at: util.nowIso() });
  rec.set('annotations', notes);
  app.save(rec);
  ctx.auditInfo = { collection: 'temp_logs', record: rec.id, summary: 'Annotated a temperature log: ' + util.clip(text, 120), outlet: rec.getString('outlet') };
  return S().logView({ id: rec.id, point: rec.getString('point'), value: rec.getFloat('value'), unit: rec.getString('unit'), ok: rec.getBool('ok'), action: rec.getString('action'), action_code: rec.getString('action_code'), staff: rec.getString('staff'), at: rec.getString('at'), day: rec.getString('day'), run: rec.getString('run'), annotations: JSON.stringify(notes) });
}

/** temps.logs: the logs of a period (default the last 7 trading days), one point or all, oldest first. */
function logsOp(ctx, p) {
  const util = u();
  const app = ctx.app;
  const o = S().outletOf(ctx, p);
  const clk = S().clock(app, o.id);
  const to = util.day(p, 'to', clk.day);
  const from = util.day(p, 'from', util.dayAdd(to, -6));
  if (from > to) throw util.fail(400, 'from is after to.', 'invalid_param', { param: 'from' });
  if (util.daysBetween(from, to) > 400) throw util.fail(400, 'At most 400 days at a time.', 'invalid_param', { param: 'from' });
  const point = util.str(p, 'point', '');
  if (point !== '') pointRef(ctx, point);
  const outOnly = util.bool(p, 'out_only', false);
  const bind = { o: o.id, f: from, t: to, p: point };
  const where = 'outlet = {:o} AND day >= {:f} AND day <= {:t}' + (point !== '' ? ' AND point = {:p}' : '') + (outOnly ? ' AND ok = FALSE' : '');
  const logs = util.rows(app, 'SELECT ' + Object.keys(S().LOG_SHAPE).join(', ') + ' FROM temp_logs WHERE ' + where + ' ORDER BY at LIMIT 5000', S().LOG_SHAPE, bind).map(S().logView);
  const pts = util.rows(app, 'SELECT ' + Object.keys(S().POINT_SHAPE).join(', ') + ' FROM temp_points WHERE outlet = {:o} ORDER BY sort, name', S().POINT_SHAPE, { o: o.id }).map(S().pointView);
  return { outlet: o.id, from: from, to: to, points: pts, logs: logs, out: logs.filter((l) => !l.ok).length };
}

module.exports = { ACTIONS: ACTIONS, actionsFor: actionsFor, pointOf: pointOf, pointsOp: pointsOp, pointSaveOp: pointSaveOp, pointArchiveOp: pointArchiveOp, writeLog: writeLog, logOp: logOp, annotateOp: annotateOp, logsOp: logsOp };
