/// <reference path="../pb_data/types.d.ts" />
/**
 * Putting back a change your AI agent made directly (Activity, audit.revert):
 * a checklist or HACCP plan it drafted, a temperature point, a shelf life or
 * a certificate it added or changed. Each write answers `undo`:
 *
 *   { collection, id, created: true }             a record it made (removed; archived
 *                                                 when something points to it since)
 *   { collection, id, before: { field: value } }  fields it changed (set back)
 *
 * Runs, logs and labels are never undone: they are records of what people did.
 */

let _m = {};
function L(name) {
  if (_m[name] === undefined) _m[name] = require(`${__hooks}/${name}.js`);
  return _m[name];
}
function u() {
  return L('lib_util');
}

const ALLOWED = ['checklists', 'temp_points', 'shelf_lives', 'certificates', 'haccp_plans'];

function removeMade(app, collection, id) {
  const util = u();
  const r = util.byId(app, collection, id);
  if (r === null) return;
  if (collection === 'checklists' && util.count(app, 'SELECT COUNT(*) AS n FROM checklist_runs WHERE checklist = {:c}', { c: id }) > 0) {
    r.set('status', 'archived');
    app.save(r);
    return;
  }
  if (collection === 'temp_points' && util.count(app, 'SELECT COUNT(*) AS n FROM temp_logs WHERE point = {:p}', { p: id }) > 0) {
    r.set('active', false);
    app.save(r);
    return;
  }
  if (collection === 'certificates') {
    r.set('active', false);
    app.save(r);
    return;
  }
  if (collection === 'haccp_plans' && r.getString('status') !== 'draft') throw util.fail(409, 'This plan was activated since: it stays.', 'conflict');
  app.delete(r);
}

function setBack(app, collection, id, before) {
  const r = u().byId(app, collection, id);
  if (r === null) return;
  if (collection === 'haccp_plans' && r.getString('status') !== 'draft') throw u().fail(409, 'This plan was activated since: it stays.', 'conflict');
  for (const k of Object.keys(before || {})) {
    if (collection === 'checklists' && k === 'schedule') r.set('schedule', before.schedule);
    else r.set(k, before[k]);
  }
  app.save(r);
}

function restore(ctx, info) {
  const util = u();
  const res = (info && info.result) || {};
  const un = res.undo;
  if (!un || typeof un !== 'object' || ALLOWED.indexOf(un.collection) < 0) throw util.fail(409, 'This change cannot be put back.', 'conflict');
  ctx.app.runInTransaction((tx) => {
    if (un.created === true) removeMade(tx, un.collection, un.id);
    else if (un.before) setBack(tx, un.collection, un.id, un.before);
  });
  L('lib_audit').note(ctx, { collection: un.collection, record: un.id || '', summary: 'Put back a food safety change' });
  return { undone: true };
}

module.exports = { restore: restore };
